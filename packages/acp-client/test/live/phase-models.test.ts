import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AcpEvent } from '../../src'
import { startEngine, type LiveEngine } from './engine'

/**
 * Model profiles and per-phase roles against a real engine: `SAYA_BIN=/path/to/saya npm run
 * test:live`. Throwaway home, no key, no model call: every profile is a local runtime (no key
 * needed) pointed at a loopback port nothing listens on, and no prompt is ever sent.
 */
const bin = process.env.SAYA_BIN

const local = (name: string, model: string) => ({
    name,
    provider: 'ollama',
    model,
    baseUrl: 'http://127.0.0.1:9',
})

describe.skipIf(!bin)('live engine phase models (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    let events: AcpEvent[] = []
    const setup = () => engine.client.saya.setup

    const watch = () => {
        events = []
        const client = engine.client
        void (async () => {
            for await (const event of client.events()) events.push(event)
        })()
    }

    beforeAll(async () => {
        engine = startEngine(bin as string, 'phases')
        watch()
        await engine.client.initialize()
    })
    afterAll(() => engine?.stop())

    it('advertises setup version 3 and the phase models', () => {
        expect(setup().version).toBeGreaterThanOrEqual(3)
        expect(setup().phaseModels).toBe(true)
        expect(engine.client.capabilities?.saya.phaseModels?.version).toBeGreaterThanOrEqual(1)
    })

    it('starts with no profile and no role', async () => {
        expect(await setup().profiles()).toMatchObject({ profiles: [], roles: {} })
    })

    it('plans profiles with roles, applies them and still reads them after a restart', async () => {
        const plan = await setup().plan({
            profiles: {
                upsert: [
                    { ...local('planner', 'plan-model'), description: 'deep planning' },
                    local('builder', 'build-model'),
                    local('sider', 'side-model'),
                ],
            },
            roles: { plan: 'planner', build: 'builder', side: 'sider' },
        })
        expect(plan.changes.map(c => c.path)).toEqual(
            expect.arrayContaining([
                'ai.endpoints.planner',
                'ai.endpoints.builder',
                'ai.roles.plan',
                'ai.roles.build',
                'ai.roles.side',
            ])
        )
        const { written } = await setup().apply(plan.planId)
        expect(written).toHaveLength(1)

        await engine.restart()
        watch()
        await engine.client.initialize()
        const info = await setup().profiles()
        expect(info.profiles.map(p => p.name)).toEqual(['builder', 'planner', 'sider'])
        const planner = info.profiles.find(p => p.name === 'planner')
        expect(planner).toMatchObject({
            provider: 'ollama',
            model: 'plan-model',
            description: 'deep planning',
            layer: 'user',
            editable: true,
            usable: true,
        })
        expect(info.roles).toEqual({
            plan: { profile: 'planner', layer: 'user', editable: true },
            build: { profile: 'builder', layer: 'user', editable: true },
            side: { profile: 'sider', layer: 'user', editable: true },
        })
    })

    describe('in a chat', () => {
        let sessionId: string

        it('opens with the build phase active and every role bound', async () => {
            sessionId = (await engine.client.newSession({ cwd: engine.workspace })).sessionId
            const phases = await engine.client.saya.phaseModels(sessionId)
            expect(phases.active).toBe('build')
            expect(phases.build).toMatchObject({ profile: 'builder', model: 'build-model' })
            expect(phases.plan).toMatchObject({ profile: 'planner', model: 'plan-model' })
            expect(phases.side).toMatchObject({ profile: 'sider', model: 'side-model' })
            for (const slot of [phases.build, phases.plan, phases.side])
                expect(slot?.overridden).toBe(false)
        })

        it('switches to the plan model when the mode is plan, and says so in an update', async () => {
            await engine.client.setMode(sessionId, 'plan')
            const switched = events.flatMap(e =>
                e.type === 'session_update' &&
                e.sessionId === sessionId &&
                e.update.sessionUpdate === 'session_info_update' &&
                e.update.phaseModel
                    ? [e.update.phaseModel]
                    : []
            )
            expect(switched.at(-1)).toMatchObject({
                phase: 'plan',
                profile: 'planner',
                model: 'plan-model',
            })
            expect((await engine.client.saya.phaseModels(sessionId)).active).toBe('plan')
        })

        it('overrides one phase for this chat only, and resets it', async () => {
            const over = await engine.client.saya.setPhaseModel(sessionId, 'plan', 'sider')
            expect(over.plan).toMatchObject({
                profile: 'sider',
                model: 'side-model',
                overridden: true,
            })
            expect(over.build.overridden).toBe(false)
            // Nothing was written: the configured role is still the planner.
            const roles = (await setup().profiles()).roles
            expect(roles.plan?.profile).toBe('planner')

            const reset = await engine.client.saya.setPhaseModel(sessionId, 'plan', null)
            expect(reset.plan).toMatchObject({
                profile: 'planner',
                model: 'plan-model',
                overridden: false,
            })
        })

        it('refuses a profile it does not have', async () => {
            await expect(
                engine.client.saya.setPhaseModel(sessionId, 'build', 'ghost')
            ).rejects.toMatchObject({ code: expect.any(Number) as number })
        })
    })

    it('refuses to remove a profile a role uses, and a role that names no profile', async () => {
        await expect(setup().plan({ profiles: { remove: ['planner'] } })).rejects.toMatchObject({
            code: -32002,
        })
        await expect(setup().plan({ roles: { plan: 'ghost' } })).rejects.toMatchObject({
            code: -32002,
        })
        // Clearing the role in the same plan is allowed.
        const plan = await setup().plan({
            profiles: { remove: ['planner'] },
            roles: { plan: null },
        })
        expect(plan.changes.length).toBeGreaterThan(0)
    })
})
