import { describe, expect, it } from 'vitest'
import { CapabilityError, ProtocolError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const advertising = {
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { setup: {} } },
    },
}

async function ready(advertise = true) {
    const ctx = setup()
    if (advertise) ctx.agent.on('initialize', () => advertising)
    await ctx.client.initialize()
    return ctx
}

describe('setup capability', () => {
    it('reads the advertisement', async () => {
        const { client } = await ready()
        expect(client.capabilities?.saya.setup).toBeDefined()
        const plain = await ready(false)
        expect(plain.client.capabilities?.saya.setup).toBeUndefined()
    })

    it('never calls a setup method the engine did not advertise', async () => {
        const { client, agent } = await ready(false)
        await expect(client.saya.setup.status()).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.setup.providers()).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.setup.apply('p1')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.setup.probe()).rejects.toBeInstanceOf(CapabilityError)
        expect(agent.received.filter(f => String(f.method).startsWith('_saya/setup'))).toEqual([])
    })
})

describe('setup requests', () => {
    it('reads the status', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/status', () => ({
            configured: true,
            provider: 'openai',
            model: 'm1',
            endpointHost: 'api.example.com',
            baseUrl: 'https://api.example.com/v1',
            keySource: 'keyring',
            keyName: 'openai',
            problems: [],
        }))
        expect(await client.saya.setup.status()).toEqual({
            configured: true,
            provider: 'openai',
            model: 'm1',
            endpointHost: 'api.example.com',
            baseUrl: 'https://api.example.com/v1',
            keySource: 'keyring',
            keyName: 'openai',
            problems: [],
        })
        expect(sent(agent, '_saya/setup/status')[0]?.params).toEqual({})
    })

    it('reads an unconfigured status with only the required members', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/status', () => ({
            configured: false,
            keySource: 'none',
            problems: ['no provider'],
        }))
        expect(await client.saya.setup.status()).toEqual({
            configured: false,
            keySource: 'none',
            problems: ['no provider'],
        })
    })

    it('refuses a key source it does not know', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/status', () => ({
            configured: false,
            keySource: 'cloud',
            problems: [],
        }))
        await expect(client.saya.setup.status()).rejects.toBeInstanceOf(ProtocolError)
    })

    it('lists the providers', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/providers', () => ({
            providers: [
                { id: 'openai', name: 'OpenAI', needsBaseUrl: false, models: ['a', 'b'] },
                { id: 'custom', name: 'Custom', needsBaseUrl: true, keyEnvVar: 'X_KEY' },
            ],
        }))
        expect(await client.saya.setup.providers()).toEqual([
            { id: 'openai', name: 'OpenAI', needsBaseUrl: false, models: ['a', 'b'] },
            { id: 'custom', name: 'Custom', needsBaseUrl: true, keyEnvVar: 'X_KEY' },
        ])
    })

    it('plans, then applies exactly the planned change', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/plan', () => ({
            planId: 'p1',
            file: '/h/config.toml',
            created: true,
            changes: [
                { path: 'ai.model', after: 'm1' },
                { path: 'ai.base_url', before: 'https://old/v1', after: null },
            ],
        }))
        agent.on('_saya/setup/apply', () => ({ written: ['/h/config.toml'] }))
        const plan = await client.saya.setup.plan({
            provider: 'openai',
            model: 'm1',
            keyName: 'openai',
        })
        expect(plan).toEqual({
            planId: 'p1',
            file: '/h/config.toml',
            created: true,
            changes: [
                { path: 'ai.model', after: 'm1' },
                { path: 'ai.base_url', before: 'https://old/v1', after: null },
            ],
        })
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual({
            provider: 'openai',
            model: 'm1',
            keyName: 'openai',
        })
        expect(await client.saya.setup.apply('p1')).toEqual({ written: ['/h/config.toml'] })
        expect(sent(agent, '_saya/setup/apply')[0]?.params).toEqual({ planId: 'p1' })
    })

    it('leaves the key name out when there is none', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/plan', () => ({
            planId: 'p',
            file: '/h/c.toml',
            created: false,
            changes: [],
        }))
        await client.saya.setup.plan({ provider: 'ollama', model: 'm' })
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual({
            provider: 'ollama',
            model: 'm',
        })
    })

    it('passes a base URL only when given', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/plan', () => ({
            planId: 'p',
            file: '/h/c.toml',
            created: false,
            changes: [],
        }))
        await client.saya.setup.plan({
            provider: 'c',
            model: 'm',
            baseUrl: 'https://h/v1',
            keyName: 'c',
        })
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual({
            provider: 'c',
            model: 'm',
            baseUrl: 'https://h/v1',
            keyName: 'c',
        })
    })

    it('probes the connection', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/probe', () => ({ ok: false, message: 'rejected' }))
        expect(await client.saya.setup.probe()).toEqual({ ok: false, message: 'rejected' })
    })
})
