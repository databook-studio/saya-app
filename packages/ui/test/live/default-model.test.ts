import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from '../../../acp-client/test/live/engine'
import { defaultModelTarget, ONLY_THE_MODEL } from '../../src/models/default-model'

/**
 * Changing only the default model against a real engine: what it reports must be enough to write
 * the choice back without losing the key reference. Settings are written and read; no provider
 * is contacted. Run as the other live tests are.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine: changing the default model (needs SAYA_BIN)', () => {
    let engine: LiveEngine

    beforeAll(async () => {
        engine = startEngine(bin as string, 'default-model')
        await engine.client.initialize()
    })
    afterAll(async () => {
        await engine?.stop()
    })

    const save = async (request: {
        provider: string
        model: string
        keyName?: string
        baseUrl?: string
    }) => {
        const setup = engine.client.saya.setup
        const plan = await setup.plan(request)
        await setup.apply(plan.planId)
        await engine.restart()
        await engine.client.initialize()
        return engine.client.saya.setup.status()
    }

    it.each([
        ['openai', 'no-such-entry-saya-live-test'],
        ['anthropic', undefined],
        ['ollama', undefined],
    ])('keeps the rest of the %s choice (key name %s)', async (provider, keyName) => {
        const before = await save({ provider, model: 'first', ...(keyName ? { keyName } : {}) })
        const providers = await engine.client.saya.setup.providers()
        const target = defaultModelTarget(providers, before)
        expect(target, JSON.stringify(before)).toBeDefined()
        const request = {
            provider: target!.provider.id,
            model: 'second',
            ...(target!.keyName ? { keyName: target!.keyName } : {}),
        }
        // The review refuses anything else, so this is what lets the change be saved.
        const plan = await engine.client.saya.setup.plan(request)
        expect(plan.changes.map(c => c.path)).toEqual([...ONLY_THE_MODEL])
        const after = await save(request)
        expect(after).toMatchObject({
            provider,
            model: 'second',
            keySource: before.keySource,
            ...(before.keyName ? { keyName: before.keyName } : {}),
        })
        expect(after.endpointHost).toBe(before.endpointHost)
    })

    it('lists the loss of a custom address in the plan, so the review can refuse it', async () => {
        const address = 'http://localhost:9999'
        await save({ provider: 'ollama', model: 'first', baseUrl: address })
        const plan = await engine.client.saya.setup.plan({ provider: 'ollama', model: 'second' })
        // A local provider goes back to its own address, a hosted one drops the line.
        expect(plan.changes.map(c => c.path)).toContain('ai.base_url')
    })
})
