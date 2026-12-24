import { AcpClient, createMemoryPair, RpcError } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

async function setup(phaseModels = true) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, phaseModels })
    const client = new AcpClient({ transport: pair.client })
    await client.initialize()
    const { sessionId } = await client.newSession({ cwd: '/work/notes' })
    return { client, sessionId }
}

describe('the scripted engine: phase models', () => {
    it('advertises them only when asked to', async () => {
        expect((await setup()).client.capabilities?.saya.phaseModels).toEqual({ version: 1 })
        expect((await setup(false)).client.capabilities?.saya.phaseModels).toBeUndefined()
    })

    it('lists profiles from two layers, one of them unusable, and the role in force', async () => {
        const { client } = await setup()
        const info = await client.saya.setup.profiles()
        expect(info.profiles.map(p => [p.name, p.layer, p.usable])).toEqual([
            ['planner', 'user', true],
            ['fast', 'user', true],
            ['team', 'project', false],
        ])
        expect(info.profiles.find(p => p.name === 'team')?.problem).toBeTruthy()
        expect(info.roles.plan).toEqual({ profile: 'planner', layer: 'user', editable: true })
    })

    it('reports the model of each phase and overrides one for this chat only', async () => {
        const { client, sessionId } = await setup()
        expect((await client.saya.phaseModels(sessionId)).plan).toMatchObject({
            profile: 'planner',
            overridden: false,
        })
        const set = await client.saya.setPhaseModel(sessionId, 'build', 'fast')
        expect(set.build).toMatchObject({ profile: 'fast', overridden: true })
        const reset = await client.saya.setPhaseModel(sessionId, 'build', null)
        expect(reset.build).toMatchObject({ profile: null, overridden: false })
        const other = await client.newSession({ cwd: '/work/notes' })
        await client.saya.setPhaseModel(sessionId, 'build', 'fast')
        expect((await client.saya.phaseModels(other.sessionId)).build.overridden).toBe(false)
    })

    it('refuses an unusable profile with a reason', async () => {
        const { client, sessionId } = await setup()
        const error = await client.saya.setPhaseModel(sessionId, 'plan', 'team').catch(e => e)
        expect(error).toBeInstanceOf(RpcError)
        expect((error as RpcError).code).toBe(-32002)
        expect((error as RpcError).detail).toMatch(/No key/)
    })

    it('plans and applies profile and role changes, and refuses removing a profile a role uses', async () => {
        const { client } = await setup()
        const { setup: s } = client.saya
        const bad = await s.plan({ profiles: { remove: ['planner'] } }).catch(e => e)
        expect((bad as RpcError).detail).toMatch(/role plan/)
        const plan = await s.plan({
            profiles: { upsert: [{ name: 'writer', provider: 'openai', model: 'gpt-x' }] },
            roles: { build: 'writer', plan: null },
        })
        expect(plan.changes.map(c => c.path)).toEqual([
            'ai.endpoints.writer',
            'ai.roles.plan',
            'ai.roles.build',
        ])
        await s.apply(plan.planId)
        const info = await s.profiles()
        expect(info.profiles.map(p => p.name)).toContain('writer')
        expect(info.roles.plan).toBeUndefined()
        expect(info.roles.build?.profile).toBe('writer')
    })
})
