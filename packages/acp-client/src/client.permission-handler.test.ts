import { describe, expect, it, vi } from 'vitest'
import type { PermissionDecision, PermissionHandler } from './protocol/permission'
import { tick, type TestAgent } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

const request = (id: string) => ({
    id,
    method: 'session/request_permission',
    params: {
        sessionId: 's1',
        toolCall: { toolCallId: 'c1', title: 'run it', kind: 'execute', status: 'pending' },
        options: [
            { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
            { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
        ],
    },
})
const answerTo = (agent: TestAgent, id: string) =>
    agent.received.find(f => f.id === id && !('method' in f))?.result
const CANCELLED = { outcome: { outcome: 'cancelled' } }
const allow: PermissionHandler = () => ({ outcome: 'selected', optionId: 'allow_once' })

describe('onPermissionRequest: a handler attached after construction', () => {
    it('is asked, and its answer is returned', async () => {
        const { client, agent } = await ready()
        const handler = vi.fn(allow)
        client.onPermissionRequest(handler)
        agent.send(request('r1'))
        await tick()
        expect(handler).toHaveBeenCalledOnce()
        expect(answerTo(agent, 'r1')).toEqual({
            outcome: { outcome: 'selected', optionId: 'allow_once' },
        })
    })

    it('denies before any handler is attached', async () => {
        const { agent } = await ready()
        agent.send(request('r1'))
        await tick()
        expect(answerTo(agent, 'r1')).toEqual(CANCELLED)
    })

    it('denies again after the returned function unsubscribes', async () => {
        const { client, agent } = await ready()
        const off = client.onPermissionRequest(allow)
        off()
        agent.send(request('r1'))
        await tick()
        expect(answerTo(agent, 'r1')).toEqual(CANCELLED)
    })

    it('is idempotent to unsubscribe twice', async () => {
        const { client, agent } = await ready()
        const off = client.onPermissionRequest(allow)
        off()
        off()
        agent.send(request('r1'))
        await tick()
        expect(answerTo(agent, 'r1')).toEqual(CANCELLED)
    })

    it('lets a later registration replace the earlier one; the stale unsubscribe is a no-op', async () => {
        const { client, agent } = await ready()
        const first = vi.fn(allow)
        const second = vi.fn(allow)
        const offFirst = client.onPermissionRequest(first)
        client.onPermissionRequest(second)
        offFirst()
        agent.send(request('r1'))
        await tick()
        expect(first).not.toHaveBeenCalled()
        expect(second).toHaveBeenCalledOnce()
        expect(answerTo(agent, 'r1')).toMatchObject({ outcome: { outcome: 'selected' } })
    })

    it('survives an unsubscribe and re-subscribe cycle (StrictMode effect order)', async () => {
        const { client, agent } = await ready()
        client.onPermissionRequest(allow)()
        client.onPermissionRequest(allow)
        agent.send(request('r1'))
        await tick()
        expect(answerTo(agent, 'r1')).toMatchObject({ outcome: { outcome: 'selected' } })
    })

    it.each([
        ['unsubscribed', (off: () => void) => off()],
        [
            'replaced',
            (_off: () => void, c: { onPermissionRequest: (h: PermissionHandler) => unknown }) =>
                c.onPermissionRequest(allow),
        ],
    ])(
        'cancels a prompt still open when its handler is %s, and answers cancelled',
        async (_n, act) => {
            const { client, agent } = await ready()
            let aborted = false
            let release!: (d: PermissionDecision) => void
            const off = client.onPermissionRequest(
                (_r, ctx) =>
                    new Promise<PermissionDecision>(resolve => {
                        release = resolve
                        ctx.signal.addEventListener('abort', () => (aborted = true))
                    })
            )
            agent.send(request('r1'))
            await tick()
            act(off, client)
            expect(aborted).toBe(true)
            release({ outcome: 'selected', optionId: 'allow_once' })
            await tick()
            expect(answerTo(agent, 'r1')).toEqual(CANCELLED)
        }
    )

    it('replaces the handler given at construction', async () => {
        const initial = vi.fn(allow)
        const { client, agent } = await ready({ handlers: { requestPermission: initial } })
        const later = vi.fn(allow)
        client.onPermissionRequest(later)
        agent.send(request('r1'))
        await tick()
        expect(initial).not.toHaveBeenCalled()
        expect(later).toHaveBeenCalledOnce()
    })
})

describe('hasPermissionHandler', () => {
    it('tells whether anyone can currently answer an approval', async () => {
        const { client } = setup()
        expect(client.hasPermissionHandler).toBe(false)
        const off = client.onPermissionRequest(allow)
        expect(client.hasPermissionHandler).toBe(true)
        off()
        expect(client.hasPermissionHandler).toBe(false)
    })

    it('is true when the handler came from the constructor', () => {
        const { client } = setup({ handlers: { requestPermission: allow } })
        expect(client.hasPermissionHandler).toBe(true)
    })
})

describe('insertText capability is decided at initialize time only', () => {
    it('is not advertised when no insertText handler is given, whatever is attached later', async () => {
        const { client, agent } = setup()
        client.onPermissionRequest(allow)
        await client.initialize()
        expect(sent(agent, 'initialize')[0]?.params).toMatchObject({ clientCapabilities: {} })
        expect(sent(agent, 'initialize')[0]?.params).not.toHaveProperty('clientCapabilities._meta')
    })

    it('answers an insertText request with method-not-found when it was never advertised', async () => {
        const { client, agent } = await ready()
        client.onPermissionRequest(allow)
        agent.send({
            id: 'i1',
            method: '_saya/insertText',
            params: { sessionId: 's1', text: 'x', target: 'cursor' },
        })
        await tick()
        expect(agent.received.find(f => f.id === 'i1')).toMatchObject({ error: { code: -32601 } })
    })
})
