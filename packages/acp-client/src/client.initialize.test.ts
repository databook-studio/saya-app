import { describe, expect, it } from 'vitest'
import { IncompatibleEngineError, ProtocolError, RequestTimeoutError } from './protocol/errors'
import { INIT_RESULT, SILENT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

describe('initialize', () => {
    it('declares the version and no capabilities by default, then exposes what the engine reports', async () => {
        const { client, agent } = setup()
        const result = await client.initialize()
        expect(sent(agent, 'initialize')[0]).toMatchObject({
            id: 1,
            params: { protocolVersion: 1, clientCapabilities: {} },
        })
        expect(result.agentInfo).toEqual({ name: 'saya', title: 'Saya', version: '0.5.8' })
        expect(client.capabilities).toMatchObject({
            loadSession: true,
            prompt: { image: true, audio: false, embeddedContext: true },
            sessions: { list: true, close: true },
            saya: {
                contextAttach: { maxItems: 8, maxItemBytes: 16384, maxTotalBytes: 65536 },
                insertText: { targets: ['cursor', 'newCell'], maxBytes: 65536 },
            },
        })
        expect(client.capabilities?.saya).not.toHaveProperty('hostConnections')
    })

    it('sends clientInfo when given, and advertises insertText only with a handler', async () => {
        const plain = setup({ clientInfo: { name: 'saya-app', version: '1.0.0' } })
        await plain.client.initialize()
        expect(sent(plain.agent, 'initialize')[0]?.params).toEqual({
            protocolVersion: 1,
            clientCapabilities: {},
            clientInfo: { name: 'saya-app', version: '1.0.0' },
        })
        const withInsert = setup({ handlers: { insertText: () => ({ applied: true }) } })
        await withInsert.client.initialize()
        expect(sent(withInsert.agent, 'initialize')[0]?.params).toMatchObject({
            clientCapabilities: { _meta: { saya: { insertText: true } } },
        })
    })

    it('is idempotent once it has succeeded: a second call returns the same result without a frame', async () => {
        const { client, agent } = setup()
        const first = await client.initialize()
        expect(await client.initialize()).toBe(first)
        expect(sent(agent, 'initialize')).toHaveLength(1)
    })

    it('does not cache a failed initialize: the next call tries again', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({ ...INIT_RESULT, protocolVersion: 2 }))
        await client.initialize().catch(() => undefined)
        agent.on('initialize', () => INIT_RESULT)
        await expect(client.initialize()).resolves.toMatchObject({ protocolVersion: 1 })
        expect(sent(agent, 'initialize')).toHaveLength(2)
    })

    it('refuses an engine outside the supported range and stays uninitialised', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({ ...INIT_RESULT, protocolVersion: 2 }))
        const error = await client.initialize().catch((e: unknown) => e)
        expect(error).toBeInstanceOf(IncompatibleEngineError)
        expect(error).toMatchObject({
            engineProtocolVersion: 2,
            supportedMin: 1,
            supportedMax: 1,
            engineVersion: '0.5.8',
        })
        expect(client.capabilities).toBeUndefined()
        await expect(client.newSession({ cwd: '/w' })).rejects.toBeInstanceOf(ProtocolError)
    })

    it('rejects a malformed initialize result naming the method', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({ agentCapabilities: {} }))
        await expect(client.initialize()).rejects.toMatchObject({ method: 'initialize' })
    })

    it('rejects a missing agentInfo version', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({ protocolVersion: 1, agentInfo: { name: 'saya' } }))
        await expect(client.initialize()).rejects.toBeInstanceOf(ProtocolError)
    })

    it('defaults absent capabilities to off', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({ protocolVersion: 1 }))
        await client.initialize()
        expect(client.capabilities).toEqual({
            loadSession: false,
            prompt: { image: false, audio: false, embeddedContext: false },
            sessions: { list: false, close: false },
            saya: {},
        })
    })

    it('times out with the configured request timeout', async () => {
        const { client, agent } = setup({ requestTimeoutMs: 20 })
        agent.on('initialize', () => SILENT)
        await expect(client.initialize()).rejects.toBeInstanceOf(RequestTimeoutError)
    })
})
