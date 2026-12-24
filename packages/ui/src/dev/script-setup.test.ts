import { AcpClient, createMemoryPair } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

async function setup(keys = new Set<string>()) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, keys })
    const client = new AcpClient({ transport: pair.client })
    await client.initialize()
    return { setup: client.saya.setup, keys }
}

describe('the scripted engine: setup v2', () => {
    it('advertises version 2 and lists every group with connection facts', async () => {
        const { setup: s } = await setup()
        expect(s.version).toBe(2)
        const providers = await s.providers()
        const groups = new Set(providers.map(p => p.group))
        expect([...groups].sort()).toEqual(['cloud', 'custom', 'hosted', 'popular'])
        expect(providers.find(p => p.connection?.active)?.id).toBe('anthropic')
        expect(providers.find(p => p.id === 'azure')?.cloud?.fields.length).toBeGreaterThan(0)
    })

    it('lists models with facts, live for a keyed provider', async () => {
        const { setup: s } = await setup(new Set(['openai']))
        const live = await s.models({ provider: 'openai', keyName: 'openai' })
        expect(live.live).toBe(true)
        expect(live.models[0]).toMatchObject({ contextWindow: expect.any(Number) })
        const built = await s.models({ provider: 'groq' })
        expect(built.live).toBe(false)
        expect(built.message).toBeTruthy()
    })

    it('finds local runtimes, and the hosts it was given', async () => {
        const { setup: s } = await setup()
        const found = await s.local(['http://nas:11434'])
        expect(found.runtimes.map(r => r.id)).toEqual(['ollama', 'lmstudio', 'ollama'])
        expect(found.runtimes[2]?.baseUrl).toBe('http://nas:11434')
    })

    it('checks a candidate: no key is an auth failure, a stored key works, a bad model is classified', async () => {
        const keys = new Set<string>()
        const { setup: s } = await setup(keys)
        expect(await s.check({ provider: 'openai', model: 'gpt-x' })).toMatchObject({
            ok: false,
            code: 'auth',
        })
        keys.add('openai')
        expect(
            await s.check({ provider: 'openai', model: 'gpt-x', keyName: 'openai' })
        ).toMatchObject({ ok: true, code: 'ok' })
        expect(
            await s.check({ provider: 'openai', model: 'no-such-model', keyName: 'openai' })
        ).toMatchObject({ ok: false, code: 'model' })
    })

    it('plans and applies a provider change, which becomes the active one', async () => {
        const keys = new Set(['openai'])
        const { setup: s } = await setup(keys)
        const plan = await s.plan({ provider: 'openai', model: 'gpt-x', keyName: 'openai' })
        expect(plan.changes.map(c => c.path)).toContain('ai.provider')
        await s.apply(plan.planId)
        expect((await s.status()).provider).toBe('openai')
        expect((await s.providers()).find(p => p.connection?.active)?.id).toBe('openai')
    })
})
