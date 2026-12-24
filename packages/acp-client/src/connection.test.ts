import { describe, expect, it, vi } from 'vitest'
import { JsonRpcConnection } from './connection'
import {
    AbortedError,
    LimitError,
    ProtocolError,
    RequestTimeoutError,
    RpcError,
    TransportClosedError,
} from './protocol/errors'
import { createMemoryPair, type MemoryEnd } from './transport/memory'

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0))

function setup(options: { maxPending?: number; maxLineBytes?: number } = {}) {
    const { client, agent } = createMemoryPair()
    const conn = new JsonRpcConnection({ transport: client, ...options })
    const incoming: unknown[] = []
    agent.onLine(line => incoming.push(JSON.parse(line)))
    const reply = (frame: unknown) => agent.send(JSON.stringify(frame))
    return { conn, agent, client, incoming, reply }
}

describe('JsonRpcConnection requests', () => {
    it('numbers requests from 1 and resolves with the result', async () => {
        const { conn, incoming, reply } = setup()
        const a = conn.request('a', { x: 1 })
        const b = conn.request('b')
        await flush()
        expect(incoming).toEqual([
            { jsonrpc: '2.0', id: 1, method: 'a', params: { x: 1 } },
            { jsonrpc: '2.0', id: 2, method: 'b' },
        ])
        reply({ jsonrpc: '2.0', id: 2, result: 'two' })
        reply({ jsonrpc: '2.0', id: 1, result: 'one' })
        await expect(a).resolves.toBe('one')
        await expect(b).resolves.toBe('two')
    })

    it('maps an error response to RpcError with the code and data', async () => {
        const { conn, reply } = setup()
        const pending = conn.request('session/new')
        reply({
            jsonrpc: '2.0',
            id: 1,
            error: { code: -32602, message: 'bad cwd', data: { f: 1 } },
        })
        const error = await pending.catch((e: unknown) => e)
        expect(error).toBeInstanceOf(RpcError)
        expect(error).toMatchObject({ code: -32602, method: 'session/new', data: { f: 1 } })
        expect((error as Error).message).toContain('bad cwd')
    })

    it('bounds the pending map and frees a slot when a request settles', async () => {
        const { conn, reply } = setup({ maxPending: 2 })
        const first = conn.request('a')
        void conn.request('b').catch(() => undefined)
        await expect(conn.request('c')).rejects.toBeInstanceOf(LimitError)
        reply({ jsonrpc: '2.0', id: 1, result: null })
        await first
        void conn.request('d').catch(() => undefined)
        expect(conn.pendingCount).toBe(2)
    })

    it('rejects with RequestTimeoutError and does not resend', async () => {
        vi.useFakeTimers()
        try {
            const { conn, incoming } = setup()
            const pending = conn.request('slow', undefined, { timeoutMs: 50 })
            const caught = pending.catch((e: unknown) => e)
            await vi.advanceTimersByTimeAsync(60)
            expect(await caught).toBeInstanceOf(RequestTimeoutError)
            expect(incoming.length).toBe(1)
            expect(conn.pendingCount).toBe(0)
        } finally {
            vi.useRealTimers()
        }
    })

    it('uses the default timeout and lets a request opt out with 0', async () => {
        vi.useFakeTimers()
        try {
            const { client } = createMemoryPair()
            const conn = new JsonRpcConnection({ transport: client, defaultTimeoutMs: 10 })
            const timed = conn.request('a').catch((e: unknown) => e)
            const untimed = conn.request('b', undefined, { timeoutMs: 0 })
            const settled = vi.fn()
            untimed.then(settled, settled)
            await vi.advanceTimersByTimeAsync(1000)
            expect(await timed).toBeInstanceOf(RequestTimeoutError)
            expect(settled).not.toHaveBeenCalled()
        } finally {
            vi.useRealTimers()
        }
    })

    it('honours an AbortSignal before and during a request', async () => {
        const { conn, incoming } = setup()
        const pre = new AbortController()
        pre.abort()
        await expect(conn.request('a', undefined, { signal: pre.signal })).rejects.toBeInstanceOf(
            AbortedError
        )
        const live = new AbortController()
        const pending = conn.request('b', undefined, { signal: live.signal })
        const caught = pending.catch((e: unknown) => e)
        live.abort()
        expect(await caught).toBeInstanceOf(AbortedError)
        await flush()
        expect(incoming.length).toBe(1)
        expect(conn.pendingCount).toBe(0)
    })

    it('ignores the late response of an abandoned request without a protocol error', async () => {
        const { conn, reply } = setup()
        const errors = vi.fn()
        conn.onProtocolError(errors)
        const live = new AbortController()
        const caught = conn.request('b', undefined, { signal: live.signal }).catch(() => undefined)
        live.abort()
        await caught
        reply({ jsonrpc: '2.0', id: 1, result: 1 })
        await flush()
        expect(errors).not.toHaveBeenCalled()
    })

    it('reports a response nobody asked for', async () => {
        const { reply, conn } = setup()
        const errors = vi.fn()
        conn.onProtocolError(errors)
        reply({ jsonrpc: '2.0', id: 99, result: 1 })
        await flush()
        expect(errors.mock.calls[0]?.[0]).toBeInstanceOf(ProtocolError)
    })

    it('rejects the pending request when the send fails', async () => {
        const { conn, client } = setup()
        client.close()
        await expect(conn.request('a')).rejects.toBeInstanceOf(TransportClosedError)
    })

    it('rejects an oversize outgoing message before sending it', async () => {
        const { conn, incoming } = setup({ maxLineBytes: 50 })
        await expect(conn.request('a', { text: 'x'.repeat(100) })).rejects.toBeInstanceOf(
            LimitError
        )
        await flush()
        expect(incoming).toEqual([])
        expect(conn.pendingCount).toBe(0)
    })
})

describe('JsonRpcConnection close', () => {
    it('rejects every pending request when the transport closes', async () => {
        const { conn, agent } = setup()
        const a = conn.request('a').catch((e: unknown) => e)
        const b = conn.request('b').catch((e: unknown) => e)
        agent.close()
        expect(await a).toBeInstanceOf(TransportClosedError)
        expect(await b).toBeInstanceOf(TransportClosedError)
        expect(conn.closed).toBe(true)
    })

    it('carries the transport error in the closed reason', async () => {
        const { conn, client } = setup()
        const pending = conn.request('a').catch((e: unknown) => e)
        ;(client as MemoryEnd).fail(new Error('process exited with 1'))
        expect((await pending) as Error).toMatchObject({
            message: expect.stringContaining('exited'),
        })
    })

    it('close() closes the transport and is idempotent', async () => {
        const { conn, client } = setup()
        await conn.close()
        await conn.close()
        expect(conn.closed).toBe(true)
        expect(() => client.send('x')).toThrow()
    })
})

describe('JsonRpcConnection incoming', () => {
    it('delivers notifications to listeners in order', async () => {
        const { conn, reply } = setup()
        const seen: unknown[] = []
        const off = conn.onNotification((method, params) => seen.push([method, params]))
        reply({ jsonrpc: '2.0', method: 'n1', params: { a: 1 } })
        reply({ jsonrpc: '2.0', method: 'n2' })
        await flush()
        off()
        reply({ jsonrpc: '2.0', method: 'n3' })
        await flush()
        expect(seen).toEqual([
            ['n1', { a: 1 }],
            ['n2', undefined],
        ])
    })

    it('answers an agent request with the handler result, keeping the id type', async () => {
        const { conn, reply, incoming } = setup()
        conn.setRequestHandler('_saya/insertText', async params => ({ applied: params !== null }))
        reply({ jsonrpc: '2.0', id: 'srv-1', method: '_saya/insertText', params: { text: 'x' } })
        await flush()
        expect(incoming).toEqual([{ jsonrpc: '2.0', id: 'srv-1', result: { applied: true } }])
    })

    it('answers an unknown method with -32601', async () => {
        const { reply, incoming } = setup()
        reply({ jsonrpc: '2.0', id: 7, method: 'fs/read_text_file', params: {} })
        await flush()
        expect(incoming).toEqual([
            { jsonrpc: '2.0', id: 7, error: { code: -32601, message: 'method not found' } },
        ])
    })

    it('maps a throwing handler to -32603 without leaking the stack', async () => {
        const { conn, reply, incoming } = setup()
        conn.setRequestHandler('boom', () => {
            throw new Error('kaput')
        })
        reply({ jsonrpc: '2.0', id: 1, method: 'boom' })
        await flush()
        expect(incoming).toEqual([
            { jsonrpc: '2.0', id: 1, error: { code: -32603, message: 'kaput' } },
        ])
    })

    it('lets a handler throw an RpcError with its own code', async () => {
        const { conn, reply, incoming } = setup()
        conn.setRequestHandler('bad', () => {
            throw new RpcError('bad', -32602, 'nope')
        })
        reply({ jsonrpc: '2.0', id: 1, method: 'bad' })
        await flush()
        expect(incoming[0]).toMatchObject({ error: { code: -32602 } })
    })

    it('bounds in-flight agent requests', async () => {
        const { conn, reply, incoming } = setup({})
        let release!: () => void
        const gate = new Promise<void>(resolve => (release = resolve))
        conn.setRequestHandler('wait', async () => gate)
        for (let id = 1; id <= 65; id += 1) reply({ jsonrpc: '2.0', id, method: 'wait' })
        await flush()
        expect(incoming).toEqual([
            {
                jsonrpc: '2.0',
                id: 65,
                error: { code: -32001, message: 'too many requests in flight' },
            },
        ])
        release()
        await flush()
        expect(incoming.length).toBe(65)
    })

    it('aborts the signal handed to a handler when the connection closes', async () => {
        const { conn, reply, agent } = setup()
        let aborted = false
        conn.setRequestHandler('wait', (_p, ctx) => {
            ctx.signal.addEventListener('abort', () => (aborted = true))
            return new Promise(() => undefined)
        })
        reply({ jsonrpc: '2.0', id: 1, method: 'wait' })
        await flush()
        agent.close()
        await flush()
        expect(aborted).toBe(true)
    })

    it('reports malformed lines and oversize lines as protocol errors and keeps going', async () => {
        const { conn, reply, agent } = setup({ maxLineBytes: 200 })
        const errors: unknown[] = []
        conn.onProtocolError(e => errors.push(e))
        const seen: string[] = []
        conn.onNotification(method => seen.push(method))
        agent.send('{broken')
        agent.send(JSON.stringify({ jsonrpc: '2.0', method: 'big', params: 'x'.repeat(300) }))
        reply({ jsonrpc: '2.0', method: 'fine' })
        await flush()
        expect(errors.length).toBe(2)
        expect(errors[1]).toBeInstanceOf(LimitError)
        expect(seen).toEqual(['fine'])
    })
})

describe('edge cases', () => {
    it('reports an error response that has no id', async () => {
        const { conn, reply } = setup()
        const errors: Error[] = []
        conn.onProtocolError(e => errors.push(e))
        reply({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } })
        await flush()
        expect(errors[0]?.message).toContain('parse error')
    })

    it('forgets the oldest abandoned ids past its memory, so a very late answer is reported', async () => {
        const { conn, reply } = setup({ maxPending: 1000 })
        const errors: Error[] = []
        conn.onProtocolError(e => errors.push(e))
        for (let i = 0; i < 300; i += 1) {
            const controller = new AbortController()
            const pending = conn
                .request('m', undefined, { signal: controller.signal })
                .catch(() => undefined)
            controller.abort()
            await pending
        }
        reply({ jsonrpc: '2.0', id: 1, result: null }) // forgotten
        reply({ jsonrpc: '2.0', id: 300, result: null }) // still remembered
        await flush()
        expect(errors.length).toBe(1)
    })

    it('onClose fires on close and immediately when already closed', async () => {
        const { conn, agent } = setup()
        const first = vi.fn()
        const off = conn.onClose(first)
        off()
        const second = vi.fn()
        conn.onClose(second)
        agent.close()
        await flush()
        expect(first).not.toHaveBeenCalled()
        expect(second).toHaveBeenCalledTimes(1)
        const late = vi.fn()
        conn.onClose(late)
        expect(late).toHaveBeenCalledTimes(1)
    })

    it('notify refuses after close', async () => {
        const { conn } = setup()
        await conn.close()
        await expect(conn.notify('x')).rejects.toBeInstanceOf(TransportClosedError)
    })

    it('rejects the request when the transport reports an asynchronous write failure', async () => {
        const transport = {
            send: () => Promise.reject(new Error('EPIPE')),
            onLine: () => () => undefined,
            onClose: () => () => undefined,
            close: () => undefined,
        }
        const conn = new JsonRpcConnection({ transport })
        await expect(conn.request('a')).rejects.toThrow('EPIPE')
        expect(conn.pendingCount).toBe(0)
    })

    it('reports a failed response write instead of throwing', async () => {
        const lines: Array<(line: string) => void> = []
        const transport = {
            send: () => Promise.reject(new Error('EPIPE')),
            onLine: (h: (line: string) => void) => (lines.push(h), () => undefined),
            onClose: () => () => undefined,
            close: () => undefined,
        }
        const conn = new JsonRpcConnection({ transport })
        const errors: Error[] = []
        conn.onProtocolError(e => errors.push(e))
        lines[0]?.('{"jsonrpc":"2.0","id":1,"method":"nope"}')
        await flush()
        expect(errors[0]?.message).toBe('EPIPE')
    })

    it('does not answer an agent request after the connection closed', async () => {
        const { conn, reply, incoming, agent } = setup()
        let release!: () => void
        conn.setRequestHandler('wait', () => new Promise<void>(resolve => (release = resolve)))
        reply({ jsonrpc: '2.0', id: 1, method: 'wait' })
        await flush()
        agent.close()
        await flush()
        release()
        await flush()
        expect(incoming).toEqual([])
    })
})

describe('notify', () => {
    it('sends notifications without an id', async () => {
        const { conn, incoming } = setup()
        await conn.notify('session/cancel', { sessionId: 's' })
        await flush()
        expect(incoming).toEqual([
            { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 's' } },
        ])
    })
})
