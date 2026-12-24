import { describe, expect, it } from 'vitest'
import {
    AbortedError,
    ProtocolError,
    RequestTimeoutError,
    CapabilityError,
} from './protocol/errors'
import type { AcpEvent } from './events'
import { SILENT, tick } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

describe('prompt', () => {
    it('sends text, resolves with the stop reason and streams updates in order', async () => {
        const { client, agent } = await ready()
        const events: AcpEvent[] = []
        client.onEvent(e => events.push(e))
        agent.on('session/prompt', params => {
            agent.update(params.sessionId as string, {
                sessionUpdate: 'agent_message_chunk',
                content: { type: 'text', text: 'Hi' },
            })
            agent.update(params.sessionId as string, {
                sessionUpdate: 'agent_message_chunk',
                content: { type: 'text', text: ' there' },
            })
            return { stopReason: 'end_turn' }
        })
        expect(await client.prompt('s1', 'hello')).toEqual({ stopReason: 'end_turn' })
        expect(sent(agent, 'session/prompt')[0]?.params).toEqual({
            sessionId: 's1',
            prompt: [{ type: 'text', text: 'hello' }],
        })
        await tick()
        expect(
            events.map(
                e =>
                    e.type === 'session_update' &&
                    e.update.sessionUpdate === 'agent_message_chunk' &&
                    e.update.content
            )
        ).toEqual([
            { type: 'text', text: 'Hi' },
            { type: 'text', text: ' there' },
        ])
    })

    it('attaches context under _meta.saya.context and validates its shape', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const item = {
            kind: 'cell',
            label: 'Cell 3',
            text: 'x',
            language: 'sql',
            source: 'n#3',
        } as const
        await client.prompt('s1', [{ type: 'text', text: 'q' }], { context: [item] })
        expect(sent(agent, 'session/prompt')[0]?.params).toEqual({
            sessionId: 's1',
            prompt: [{ type: 'text', text: 'q' }],
            _meta: { saya: { context: [item] } },
        })
        await expect(
            client.prompt('s1', 'q', {
                context: [{ kind: 'nope', label: 'l', text: 't' } as never],
            })
        ).rejects.toBeInstanceOf(ProtocolError)
        expect(sent(agent, 'session/prompt').length).toBe(1)
    })

    it('refuses context when the engine does not advertise contextAttach', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({ protocolVersion: 1, agentCapabilities: {} }))
        await client.initialize()
        await expect(
            client.prompt('s1', 'q', { context: [{ kind: 'text', label: 'l', text: 't' }] })
        ).rejects.toBeInstanceOf(CapabilityError)
    })

    it('maps an engine refusal to RpcError', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => {
            throw Object.assign(new Error('a prompt is already running'), { code: -32001 })
        })
        await expect(client.prompt('s1', 'q')).rejects.toMatchObject({ code: -32001 })
    })

    it('rejects an unknown stop reason', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => ({ stopReason: 'vibes' }))
        await expect(client.prompt('s1', 'q')).rejects.toMatchObject({ method: 'session/prompt' })
    })

    it('honours promptTimeoutMs and does not time out by default', async () => {
        const { client, agent } = await ready({ promptTimeoutMs: 20 })
        agent.on('session/prompt', () => SILENT)
        await expect(client.prompt('s', 'q')).rejects.toBeInstanceOf(RequestTimeoutError)
        const patient = await ready({ requestTimeoutMs: 5 })
        patient.agent.on('session/prompt', () => {
            setTimeout(() => patient.agent.send({ id: 2, result: { stopReason: 'end_turn' } }), 40)
            return SILENT
        })
        await expect(patient.client.prompt('s', 'q')).resolves.toEqual({ stopReason: 'end_turn' })
    })

    it('aborting sends session/cancel once and still resolves with the engine stop reason', async () => {
        const { client, agent } = await ready()
        const controller = new AbortController()
        let finish!: () => void
        const done = new Promise<void>(resolve => (finish = resolve))
        agent.end.onLine(line => {
            const frame = JSON.parse(line) as { method?: string; id?: number }
            if (frame.method === 'session/cancel') {
                finish()
                agent.send({ id: lastPromptId, result: { stopReason: 'cancelled' } })
            }
            if (frame.method === 'session/prompt') lastPromptId = frame.id as number
        })
        let lastPromptId = 0
        agent.on('session/prompt', () => SILENT)
        const prompt = client.prompt('s1', 'q', { signal: controller.signal })
        await tick()
        controller.abort()
        controller.abort()
        await done
        expect(await prompt).toEqual({ stopReason: 'cancelled' })
        expect(sent(agent, 'session/cancel')).toEqual([
            { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 's1' } },
        ])
    })

    it('refuses to start a prompt whose signal is already aborted', async () => {
        const { client, agent } = await ready()
        const controller = new AbortController()
        controller.abort()
        await expect(
            client.prompt('s1', 'q', { signal: controller.signal })
        ).rejects.toBeInstanceOf(AbortedError)
        expect(sent(agent, 'session/prompt')).toEqual([])
    })

    it('cancel() sends a notification', async () => {
        const { client, agent } = await ready()
        await client.cancel('s1')
        await tick()
        expect(sent(agent, 'session/cancel')[0]).toEqual({
            jsonrpc: '2.0',
            method: 'session/cancel',
            params: { sessionId: 's1' },
        })
    })
})
