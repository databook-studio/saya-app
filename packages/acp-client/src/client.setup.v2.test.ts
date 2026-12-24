import { describe, expect, it } from 'vitest'
import { CapabilityError, ProtocolError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const advertising = (version: number | 'none') => ({
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { setup: version === 'none' ? {} : { version } } },
    },
})

async function ready(version: number | 'none' = 2) {
    const ctx = setup()
    ctx.agent.on('initialize', () => advertising(version))
    await ctx.client.initialize()
    return ctx
}

describe('setup v2: capability', () => {
    it('reads the version; an engine without one is version 1', async () => {
        expect((await ready(2)).client.saya.setup.version).toBe(2)
        expect((await ready('none')).client.saya.setup.version).toBe(1)
    })

    it('never calls a v2 method on a v1 engine', async () => {
        const { client, agent } = await ready('none')
        const request = { provider: 'openai', model: 'm' }
        await expect(client.saya.setup.models({ provider: 'openai' })).rejects.toBeInstanceOf(
            CapabilityError
        )
        await expect(client.saya.setup.local()).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.setup.check(request)).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.setup.settings()).rejects.toBeInstanceOf(CapabilityError)
        expect(agent.received.filter(f => String(f.method).startsWith('_saya/setup'))).toEqual([])
    })
})

describe('setup v2: providers', () => {
    it('reads the connection, group, kind and cloud questions', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/providers', () => ({
            providers: [
                {
                    id: 'openai',
                    name: 'OpenAI',
                    needsBaseUrl: false,
                    keyEnvVar: 'OPENAI_API_KEY',
                    group: 'popular',
                    kind: 'key',
                    defaultBaseUrl: 'https://api.openai.com/v1',
                    keyOptional: false,
                    connection: { active: true, keyStored: false, envKey: true },
                },
                {
                    id: 'azure',
                    name: 'Azure',
                    needsBaseUrl: false,
                    group: 'cloud',
                    kind: 'cloud',
                    keyOptional: false,
                    connection: { active: false, keyStored: false, envKey: false },
                    cloud: { fields: [{ key: 'resource', label: 'Resource URL', required: true }] },
                },
            ],
        }))
        const [openai, azure] = await client.saya.setup.providers()
        expect(openai).toMatchObject({
            group: 'popular',
            kind: 'key',
            defaultBaseUrl: 'https://api.openai.com/v1',
            keyOptional: false,
            connection: { active: true, keyStored: false, envKey: true },
        })
        expect(azure?.cloud?.fields).toEqual([
            { key: 'resource', label: 'Resource URL', required: true },
        ])
    })

    it('refuses a group it does not know', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/providers', () => ({
            providers: [{ id: 'x', name: 'X', needsBaseUrl: false, group: 'galaxy' }],
        }))
        await expect(client.saya.setup.providers()).rejects.toBeInstanceOf(ProtocolError)
    })
})

describe('setup v2: models', () => {
    it('asks with the key name, never a key, and reads the facts', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/models', () => ({
            models: [
                {
                    id: 'm1',
                    contextWindow: 128000,
                    maxOutput: 4096,
                    images: true,
                    tools: true,
                    reasoning: false,
                    price: { input: 1.5, output: 6, cachedInput: 0.2 },
                    source: 'live',
                },
                { id: 'm2', source: 'catalogue' },
            ],
            live: true,
            fetchedAt: '2026-12-14T10:00:00Z',
        }))
        const result = await client.saya.setup.models({
            provider: 'openai',
            baseUrl: 'https://h/v1',
            keyName: 'openai',
            refresh: true,
        })
        expect(sent(agent, '_saya/setup/models')[0]?.params).toEqual({
            provider: 'openai',
            baseUrl: 'https://h/v1',
            keyName: 'openai',
            refresh: true,
        })
        expect(result.live).toBe(true)
        expect(result.fetchedAt).toBe('2026-12-14T10:00:00Z')
        expect(result.models[0]).toEqual({
            id: 'm1',
            contextWindow: 128000,
            maxOutput: 4096,
            images: true,
            tools: true,
            reasoning: false,
            price: { input: 1.5, output: 6, cachedInput: 0.2 },
            source: 'live',
        })
        expect(result.models[1]).toEqual({ id: 'm2', source: 'catalogue' })
    })

    it('reads the fallback message and sends only what was given', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/models', () => ({
            models: [],
            live: false,
            message: 'could not reach the host',
        }))
        const result = await client.saya.setup.models({ provider: 'ollama' })
        expect(result).toEqual({ models: [], live: false, message: 'could not reach the host' })
        expect(sent(agent, '_saya/setup/models')[0]?.params).toEqual({ provider: 'ollama' })
    })

    it('refuses a model source it does not know', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/models', () => ({
            models: [{ id: 'm', source: 'guess' }],
            live: false,
        }))
        await expect(client.saya.setup.models({ provider: 'x' })).rejects.toBeInstanceOf(
            ProtocolError
        )
    })
})

describe('setup v2: local runtimes', () => {
    it('sends the extra hosts and reads the runtimes', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/local', () => ({
            runtimes: [
                { id: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434', models: ['a'] },
            ],
            checkedAt: '2026-12-14T10:00:00Z',
        }))
        expect(await client.saya.setup.local(['http://nas:11434'])).toEqual({
            runtimes: [
                { id: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434', models: ['a'] },
            ],
            checkedAt: '2026-12-14T10:00:00Z',
        })
        expect(sent(agent, '_saya/setup/local')[0]?.params).toEqual({
            hosts: ['http://nas:11434'],
        })
    })

    it('sends no hosts member when there are none', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/local', () => ({ runtimes: [] }))
        await client.saya.setup.local()
        expect(sent(agent, '_saya/setup/local')[0]?.params).toEqual({})
    })
})

describe('setup v2: check, probe code and settings', () => {
    it('checks a candidate and reads the classified result', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/check', () => ({ ok: false, code: 'auth', message: 'rejected' }))
        const result = await client.saya.setup.check({
            provider: 'openai',
            model: 'm',
            keyName: 'openai',
            cloud: { region: 'eu' },
        })
        expect(result).toEqual({ ok: false, code: 'auth', message: 'rejected' })
        expect(sent(agent, '_saya/setup/check')[0]?.params).toEqual({
            provider: 'openai',
            model: 'm',
            keyName: 'openai',
            cloud: { region: 'eu' },
        })
    })

    it('refuses a code it does not know', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/check', () => ({ ok: false, code: 'weather', message: '' }))
        await expect(client.saya.setup.check({ provider: 'a', model: 'm' })).rejects.toBeInstanceOf(
            ProtocolError
        )
    })

    it('the probe of the configured provider carries a code when the engine sends one', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/probe', () => ({ ok: false, code: 'network', message: 'no route' }))
        expect(await client.saya.setup.probe()).toEqual({
            ok: false,
            code: 'network',
            message: 'no route',
        })
        agent.on('_saya/setup/probe', () => ({ ok: true, message: 'fine' }))
        expect(await client.saya.setup.probe()).toEqual({ ok: true, message: 'fine' })
    })

    it('reads the advanced settings with the layer that set each', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/settings', () => ({
            values: [
                { path: 'ai.small_model', value: null, layer: 'default', editable: true },
                { path: 'ai.temperature', value: 0.2, layer: 'project', editable: false },
            ],
        }))
        expect(await client.saya.setup.settings()).toEqual({
            values: [
                { path: 'ai.small_model', value: null, layer: 'default', editable: true },
                { path: 'ai.temperature', value: 0.2, layer: 'project', editable: false },
            ],
        })
    })
})

describe('setup v2: plan parameters', () => {
    it('passes settings and cloud answers, and lets provider and model be omitted', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/plan', () => ({
            planId: 'p',
            file: '/h/c.toml',
            created: false,
            changes: [],
        }))
        await client.saya.setup.plan({
            settings: { 'ai.temperature': 0.3, 'ai.small_model': null },
            cloud: { region: 'eu' },
        })
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual({
            settings: { 'ai.temperature': 0.3, 'ai.small_model': null },
            cloud: { region: 'eu' },
        })
    })
})
