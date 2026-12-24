import { describe, expect, it } from 'vitest'
import { providerEngine as engine } from '../../test/provider-engine'
import { begin, make, until } from '../../test/store-helpers'
import { modelOption, providerOption } from './modes'

const select = (id: string, current: string, values: string[]) => ({
    id,
    name: id,
    category: 'model',
    type: 'select',
    currentValue: current,
    options: values.map(v => ({ value: v, name: v })),
})

const sent = (e: ReturnType<typeof engine>) =>
    e.engine.received
        .filter(f => f.method === 'session/set_config_option')
        .map(f => f.params as { configId: string; value: string })

describe('providerOption', () => {
    it('finds the select option named provider, and nothing else', () => {
        const options = [select('model', 'a', ['a']), select('provider', 'p', ['p', 'q'])] as never
        expect(providerOption(options)?.currentValue).toBe('p')
        expect(providerOption([select('model', 'a', ['a'])] as never)).toBeUndefined()
        expect(
            providerOption([{ type: 'unknown', id: 'provider', name: 'x', raw: {} }])
        ).toBeUndefined()
    })
})

describe('SayaStore: switching the provider', () => {
    it('sets the provider option and shows the model list the engine sent back', async () => {
        const e = engine()
        const store = make(e.client)
        await begin(store)
        await store.setProvider('anthropic')
        expect(sent(e)).toEqual([{ sessionId: 's1', configId: 'provider', value: 'anthropic' }])
        const view = store.active()!
        expect(providerOption(view.configOptions)?.currentValue).toBe('anthropic')
        expect(modelOption(view.configOptions)?.options.map(o => o.value)).toEqual([
            'claude-x',
            'claude-y',
        ])
    })

    it('sends nothing for a provider the engine did not offer', async () => {
        const e = engine()
        const store = make(e.client)
        await begin(store)
        await store.setProvider('gemini')
        expect(sent(e)).toEqual([])
    })

    it('shows the engine refusal as a notice and leaves the provider as it was', async () => {
        const e = engine()
        e.engine.on('session/set_config_option', () => {
            throw { code: -32602, message: 'wait for the running turn to finish' }
        })
        const store = make(e.client)
        await begin(store)
        await store.setProvider('anthropic')
        expect(store.getSnapshot().notice).toMatch(/running turn/)
        expect(providerOption(store.active()!.configOptions)?.currentValue).toBe('ollama')
        expect(store.active()!.settingsPending).toBe(false)
    })

    it('switches the provider, then the model, in that order', async () => {
        const e = engine()
        const store = make(e.client)
        await begin(store)
        await store.setProviderModel('anthropic', 'claude-y')
        expect(sent(e).map(c => [c.configId, c.value])).toEqual([
            ['provider', 'anthropic'],
            ['model', 'claude-y'],
        ])
        expect(modelOption(store.active()!.configOptions)?.currentValue).toBe('claude-y')
    })

    it('keeps the new provider and says so when it does not list the model asked for', async () => {
        const e = engine()
        const store = make(e.client)
        await begin(store)
        await store.setProviderModel('anthropic', 'claude-z')
        expect(sent(e).map(c => c.configId)).toEqual(['provider'])
        expect(store.getSnapshot().notice).toMatch(/claude-z/)
        expect(providerOption(store.active()!.configOptions)?.currentValue).toBe('anthropic')
    })

    it('does not touch the model when the provider could not be switched', async () => {
        const e = engine()
        e.engine.on('session/set_config_option', () => {
            throw { code: -32602, message: 'busy' }
        })
        const store = make(e.client)
        await begin(store)
        await store.setProviderModel('anthropic', 'claude-y')
        expect(sent(e).map(c => c.configId)).toEqual(['provider'])
    })
})

describe('SayaStore: model facts', () => {
    it("asks the engine for a provider's models, naming the key and never carrying one", async () => {
        const e = engine()
        e.engine.on('_saya/setup/models', () => ({
            models: [{ id: 'claude-x', contextWindow: 200000, source: 'catalogue' }],
            live: false,
            message: 'catalogue only',
        }))
        const store = make(e.client)
        await begin(store)
        const facts = await store.modelFacts('anthropic')
        expect(facts?.models[0]).toMatchObject({ id: 'claude-x', contextWindow: 200000 })
        const call = e.engine.received.find(f => f.method === '_saya/setup/models')
        expect(call?.params).toEqual({ provider: 'anthropic', keyName: 'anthropic' })
    })

    it('uses the configured provider when none is given', async () => {
        const e = engine()
        e.engine.on('_saya/setup/status', () => ({
            configured: true,
            provider: 'ollama',
            keySource: 'none',
            problems: [],
        }))
        e.engine.on('_saya/setup/models', () => ({ models: [], live: true }))
        const store = make(e.client)
        await begin(store)
        await store.modelFacts(undefined)
        const call = e.engine.received.find(f => f.method === '_saya/setup/models')
        expect(call?.params).toMatchObject({ provider: 'ollama' })
    })

    it('has nothing to say on an engine without the v2 setup requests', async () => {
        const e = engine(1)
        const store = make(e.client)
        await begin(store)
        expect(await store.modelFacts('anthropic')).toBeUndefined()
        expect(e.engine.count('_saya/setup/models')).toBe(0)
    })

    it('has nothing to say when the engine cannot list', async () => {
        const e = engine()
        e.engine.on('_saya/setup/models', () => {
            throw { code: -32602, message: 'no' }
        })
        const store = make(e.client)
        await begin(store)
        expect(await store.modelFacts('anthropic')).toBeUndefined()
        await until(() => true)
    })
})
