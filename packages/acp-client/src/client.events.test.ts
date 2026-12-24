import { describe, expect, it } from 'vitest'
import type { AcpEvent } from './events'
import { TransportClosedError } from './protocol/errors'
import { SILENT, tick } from '../test/support/test-agent'
import { ready } from '../test/support/client-setup'

describe('events', () => {
    it('streams session updates, unknown notifications and protocol errors, filtered by session', async () => {
        const { client, agent } = await ready()
        const all = client.events()
        const only2 = client.events({ sessionId: 's2' })
        agent.update('s1', { sessionUpdate: 'usage_update', used: 1, size: 10 })
        agent.update('s2', { sessionUpdate: 'current_mode_update', currentModeId: 'read-only' })
        agent.send({ method: '_saya/future', params: { a: 1 } })
        agent.update('s1', { sessionUpdate: 'tool_call', title: 't' }) // malformed: no toolCallId
        agent.end.send('{broken')
        await tick()
        const first = await Promise.all([
            all.next(),
            all.next(),
            all.next(),
            all.next(),
            all.next(),
        ])
        expect(first.map(r => (r.value as AcpEvent).type)).toEqual([
            'session_update',
            'session_update',
            'notification',
            'protocol_error',
            'protocol_error',
        ])
        expect(first[3]?.value).toMatchObject({ error: { method: 'session/update' } })
        expect((await only2.next()).value as AcpEvent).toMatchObject({ sessionId: 's2' })
        await all.return?.()
        await only2.return?.()
    })

    it('ends streams and rejects pending calls when the transport closes', async () => {
        const { client, agent } = await ready()
        const stream = client.events()
        agent.end.send('{"jsonrpc":"2.0","method":"x"}')
        agent.on('session/prompt', () => SILENT)
        const prompt = client.prompt('s1', 'q').catch((e: unknown) => e)
        await tick()
        agent.end.close()
        expect(await prompt).toBeInstanceOf(TransportClosedError)
        expect((await stream.next()).done).toBe(false)
        expect((await stream.next()).done).toBe(true)
        expect(client.closed).toBe(true)
        expect((await client.events().next()).done).toBe(true)
    })

    it('close() ends the transport and every stream', async () => {
        const { client } = await ready()
        const stream = client.events()
        await client.close()
        expect((await stream.next()).done).toBe(true)
        await expect(client.newSession({ cwd: '/w' })).rejects.toBeInstanceOf(TransportClosedError)
    })
})

describe('bounds', () => {
    it('bounds in-flight calls', async () => {
        const { client, agent } = await ready({ maxPendingRequests: 1 })
        agent.on('session/new', () => SILENT)
        void client.newSession({ cwd: '/a' }).catch(() => undefined)
        await expect(client.newSession({ cwd: '/b' })).rejects.toMatchObject({ kind: 'limit' })
    })

    it('ends a slow consumer instead of dropping events', async () => {
        const { client, agent } = await ready({ maxQueuedEvents: 2 })
        const stream = client.events()
        for (let i = 0; i < 4; i += 1)
            agent.update('s', { sessionUpdate: 'usage_update', used: i, size: 9 })
        await tick()
        await stream.next()
        await stream.next()
        await expect(stream.next()).rejects.toMatchObject({ kind: 'limit' })
    })
})
