import { describe, expect, it, vi } from 'vitest'
import type { PermissionRequest } from './protocol/permission'
import { SILENT, tick, type TestAgent } from '../test/support/test-agent'
import { ready } from '../test/support/client-setup'

describe('agent requests: permission', () => {
    const request = {
        id: 'srv-1',
        method: 'session/request_permission',
        params: {
            sessionId: 's1',
            toolCall: {
                toolCallId: 'c1',
                title: 'rm -rf build',
                kind: 'execute',
                status: 'pending',
                content: [{ type: 'content', content: { type: 'text', text: 'diff' } }],
            },
            options: [
                { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
                { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
            ],
        },
    }
    const answerTo = (agent: TestAgent, id: string) =>
        agent.received.find(f => f.id === id && !('method' in f))

    it('hands the request to the handler verbatim and returns the selected option', async () => {
        const handler = vi.fn(
            (_request: PermissionRequest) =>
                ({ outcome: 'selected', optionId: 'allow_once' }) as const
        )
        const { agent } = await ready({ handlers: { requestPermission: handler } })
        agent.send(request)
        await tick()
        expect(handler.mock.calls[0]?.[0]).toMatchObject({
            sessionId: 's1',
            toolCall: { toolCallId: 'c1', title: 'rm -rf build', kind: 'execute' },
            options: [{ optionId: 'allow_once' }, { optionId: 'reject_once' }],
        })
        expect(answerTo(agent, 'srv-1')).toEqual({
            jsonrpc: '2.0',
            id: 'srv-1',
            result: { outcome: { outcome: 'selected', optionId: 'allow_once' } },
        })
    })

    it('denies when there is no handler', async () => {
        const { agent } = await ready()
        agent.send(request)
        await tick()
        expect(answerTo(agent, 'srv-1')?.result).toEqual({ outcome: { outcome: 'cancelled' } })
    })

    it.each([
        [
            'throws',
            () => {
                throw new Error('ui crashed')
            },
        ],
        [
            'returns an option that was not offered',
            () => ({ outcome: 'selected', optionId: 'allow_forever' }),
        ],
        ['returns garbage', () => ({ outcome: 'yes' })],
        ['cancels', () => ({ outcome: 'cancelled' })],
    ])('treats a handler that %s as a denial', async (_name, impl) => {
        const { agent } = await ready({ handlers: { requestPermission: impl as never } })
        agent.send(request)
        await tick()
        expect(answerTo(agent, 'srv-1')?.result).toEqual({ outcome: { outcome: 'cancelled' } })
    })

    it('aborts a stale prompt when the turn is cancelled and answers cancelled', async () => {
        let aborted = false
        let release!: (d: { outcome: 'selected'; optionId: string }) => void
        const handler = vi.fn(
            (_r, ctx: { signal: AbortSignal }) =>
                new Promise<{ outcome: 'selected'; optionId: string }>(resolve => {
                    release = resolve
                    ctx.signal.addEventListener('abort', () => (aborted = true))
                })
        )
        const { client, agent } = await ready({ handlers: { requestPermission: handler as never } })
        agent.send(request)
        await tick()
        await client.cancel('s1')
        expect(aborted).toBe(true)
        release({ outcome: 'selected', optionId: 'allow_once' })
        await tick()
        // Even though the user "selected" after the turn was cancelled, the answer is a denial.
        expect(answerTo(agent, 'srv-1')?.result).toEqual({ outcome: { outcome: 'cancelled' } })
    })

    it('aborts pending prompts of a session when its prompt settles', async () => {
        let aborted = false
        const handler = vi.fn((_r, ctx: { signal: AbortSignal }) => {
            ctx.signal.addEventListener('abort', () => (aborted = true))
            return new Promise(() => undefined)
        })
        const { client, agent } = await ready({ handlers: { requestPermission: handler as never } })
        agent.on('session/prompt', (_params, frame) => {
            agent.send(request)
            setTimeout(() => agent.send({ id: frame.id, result: { stopReason: 'end_turn' } }), 5)
            return SILENT
        })
        await client.prompt('s1', 'q')
        expect(aborted).toBe(true)
    })

    it('answers -32602 for a malformed request', async () => {
        const { agent } = await ready({
            handlers: { requestPermission: () => ({ outcome: 'cancelled' }) },
        })
        agent.send({
            id: 'srv-2',
            method: 'session/request_permission',
            params: { sessionId: 's1' },
        })
        await tick()
        expect(answerTo(agent, 'srv-2')).toMatchObject({ error: { code: -32602 } })
    })
})
