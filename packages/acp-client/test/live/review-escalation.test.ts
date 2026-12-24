import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { noGit } from '../support/engine-env'
import { startEngine, type LiveEngine } from './engine'

/**
 * Review, fallback and escalation roles against a real engine: `SAYA_BIN=/path/to/saya npm run
 * test:live`. Throwaway home, no key, no model call: every profile is a local runtime pointed at a
 * loopback port nothing listens on, and no prompt is ever sent.
 */
const bin = process.env.SAYA_BIN

const local = (name: string, model = `${name}-model`) => ({
    name,
    provider: 'ollama',
    model,
    baseUrl: 'http://127.0.0.1:9',
})

describe.skipIf(!bin)('live engine review, fallback and escalation (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    const setup = () => engine.client.saya.setup

    beforeAll(async () => {
        engine = startEngine(bin as string, 'review')
        await engine.client.initialize()
    })
    afterAll(() => engine?.stop())

    it('advertises phase models version 2 and review/escalation in setup', () => {
        expect(engine.client.capabilities?.saya.phaseModels?.version).toBeGreaterThanOrEqual(2)
        expect(setup().reviewEscalate).toBe(true)
    })

    it('plans review, escalate and fallback roles with the two settings, applies and reads them back', async () => {
        const plan = await setup().plan({
            profiles: {
                upsert: [local('builder'), local('reviewer'), local('strong'), local('backup')],
            },
            roles: {
                build: 'builder',
                review: 'reviewer',
                escalate: 'strong',
                fallback: ['backup', 'strong'],
            },
            review: { auto: 'after_changes' },
            escalation: { when: 'ask' },
        })
        expect(plan.changes.map(c => c.path)).toEqual(
            expect.arrayContaining([
                'ai.roles.review',
                'ai.roles.escalate',
                'ai.roles.fallback',
                'ai.review.auto',
                'ai.escalation.when',
            ])
        )
        await setup().apply(plan.planId)

        await engine.restart()
        await engine.client.initialize()
        const info = await setup().profiles()
        expect(info.profiles.find(p => p.name === 'backup')?.baseUrl).toBe('http://127.0.0.1:9')
        expect(info.roles.review).toEqual({ profile: 'reviewer', layer: 'user', editable: true })
        expect(info.roles.escalate).toEqual({ profile: 'strong', layer: 'user', editable: true })
        expect(info.fallback).toEqual({
            profiles: ['backup', 'strong'],
            layer: 'user',
            editable: true,
        })
        expect(info.reviewAuto).toEqual({ value: 'after_changes', layer: 'user', editable: true })
        expect(info.escalateWhen).toEqual({ value: 'ask', layer: 'user', editable: true })
    })

    describe('in a chat', () => {
        let sessionId: string
        beforeAll(async () => {
            sessionId = (await engine.client.newSession({ cwd: engine.workspace })).sessionId
        })

        it('reports the review phase next to build', async () => {
            const phases = await engine.client.saya.phaseModels(sessionId)
            expect(phases.review).toMatchObject({ profile: 'reviewer', model: 'reviewer-model' })
            expect(phases.escalated).toBeUndefined()
        })

        it('refuses a review in a folder that is not a git checkout, with the engine sentence', async () => {
            await expect(engine.client.saya.review(sessionId)).rejects.toMatchObject({
                code: -32002,
                message: expect.stringContaining(
                    noGit ? 'git is not installed' : 'needs a git workspace'
                ) as string,
            })
        })

        it('escalates now: the chat reports the stronger model and the build phase is overridden', async () => {
            await engine.client.saya.escalate(sessionId)
            const phases = await engine.client.saya.phaseModels(sessionId)
            expect(phases.escalated).toMatchObject({ profile: 'strong', model: 'strong-model' })
            expect(phases.build).toMatchObject({
                profile: 'strong',
                model: 'strong-model',
                overridden: true,
            })
        })
    })

    describe('bounds', () => {
        it('refuses a fallback list longer than 4', async () => {
            await expect(
                setup().plan({
                    profiles: { upsert: [local('f1'), local('f2')] },
                    roles: { fallback: ['backup', 'strong', 'reviewer', 'builder', 'f1'] },
                })
            ).rejects.toMatchObject({
                code: -32602,
                message: expect.stringContaining('fallback list') as string,
            })
        })

        it('refuses a fallback list that names an undeclared profile', async () => {
            await expect(
                setup().plan({ roles: { fallback: ['backup', 'ghost'] } })
            ).rejects.toMatchObject({ code: -32002 })
        })

        it('accepts 16 profiles and refuses 17', async () => {
            const names = (n: number) => Array.from({ length: n }, (_, i) => local(`p${i}`))
            // Remove the roles' profiles first so the count is exactly what is planned here.
            const clear = await setup().plan({
                roles: { build: null, review: null, escalate: null, fallback: null },
            })
            await setup().apply(clear.planId)
            const current = (await setup().profiles()).profiles.map(p => p.name)
            const removed = await setup().plan({ profiles: { remove: current } })
            await setup().apply(removed.planId)

            const sixteen = await setup().plan({ profiles: { upsert: names(16) } })
            await setup().apply(sixteen.planId)
            expect((await setup().profiles()).profiles).toHaveLength(16)
            await expect(
                setup().plan({ profiles: { upsert: [local('one-too-many')] } })
            ).rejects.toMatchObject({ code: -32002 })
        })
    })
})
