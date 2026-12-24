import { describe, expect, it } from 'vitest'
import { CapabilityError, RpcError } from './protocol/errors'
import { parseSessionUpdate } from './protocol/updates'
import { parsePermissionRequest } from './protocol/permission'
import { INIT_RESULT, tick } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const advertising = (team?: unknown) => ({
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { ...(team === undefined ? {} : { team }) } },
    },
})
const V1 = { version: 1, maxBackground: 3 }
const V2 = { version: 2, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 }

async function ready(team?: unknown) {
    const ctx = setup()
    ctx.agent.on('initialize', () => advertising(team))
    await ctx.client.initialize()
    return ctx
}

const worker = { id: 'c1', label: 'backend', status: 'running', skills: [], files: [] }

describe('team capability', () => {
    it('is absent when the engine sends none', async () => {
        const { client } = await ready()
        expect(client.capabilities?.saya.team).toBeUndefined()
    })

    it('reads version 1 and version 2', async () => {
        expect((await ready(V1)).client.capabilities?.saya.team).toEqual({
            version: 1,
            maxBackground: 3,
        })
        expect((await ready(V2)).client.capabilities?.saya.team).toEqual({
            version: 2,
            maxBackground: 3,
            maxMessages: 32,
            maxMessageBytes: 2048,
        })
    })

    it('treats a missing version as 1', async () => {
        const { client } = await ready({ maxBackground: 2 })
        expect(client.capabilities?.saya.team?.version).toBe(1)
    })
})

describe('team methods are gated on version 2', () => {
    it('never calls a team method when absent or at version 1', async () => {
        for (const team of [undefined, V1]) {
            const { client, agent } = await ready(team)
            const calls = [
                client.saya.team.list('s1'),
                client.saya.team.messages('s1'),
                client.saya.team.send('s1', 'c1', 'hi'),
                client.saya.team.control('s1', 'c1', 'pause'),
                client.saya.team.review('s1', 'c1'),
                client.saya.team.apply('s1', 'c1'),
            ]
            for (const call of calls) await expect(call).rejects.toBeInstanceOf(CapabilityError)
            expect(agent.received.filter(f => String(f.method).startsWith('_saya/team'))).toEqual(
                []
            )
        }
    })
})

describe('team methods', () => {
    it('lists workers', async () => {
        const { client, agent } = await ready(V2)
        agent.on('_saya/team/list', () => ({ workers: [worker] }))
        const list = await client.saya.team.list('s1')
        expect(sent(agent, '_saya/team/list')[0]?.params).toEqual({ sessionId: 's1' })
        expect(list.map(w => w.id)).toEqual(['c1'])
    })

    it('reads messages, passing the limit only when given', async () => {
        const { client, agent } = await ready(V2)
        agent.on('_saya/team/messages', () => ({
            messages: [{ id: 'm1', from: 'lead', to: 'c1', text: 'go', at: 't' }],
        }))
        expect(await client.saya.team.messages('s1')).toHaveLength(1)
        await client.saya.team.messages('s1', 10)
        const calls = sent(agent, '_saya/team/messages')
        expect(calls[0]?.params).toEqual({ sessionId: 's1' })
        expect(calls[1]?.params).toEqual({ sessionId: 's1', limit: 10 })
    })

    it('sends a message and controls a worker', async () => {
        const { client, agent } = await ready(V2)
        agent.on('_saya/team/send', () => ({ queued: true }))
        agent.on('_saya/team/control', () => ({ status: 'paused' }))
        expect(await client.saya.team.send('s1', 'c1', 'hello')).toBe(true)
        expect(sent(agent, '_saya/team/send')[0]?.params).toEqual({
            sessionId: 's1',
            workerId: 'c1',
            text: 'hello',
        })
        expect(await client.saya.team.control('s1', 'c1', 'pause')).toBe('paused')
        expect(sent(agent, '_saya/team/control')[0]?.params).toEqual({
            sessionId: 's1',
            workerId: 'c1',
            action: 'pause',
        })
    })

    it('hands the engine refusal sentence on', async () => {
        const { client, agent } = await ready(V2)
        agent.on('_saya/team/send', () => {
            throw { code: -32002, message: 'That worker has finished.' }
        })
        const error = await client.saya.team.send('s1', 'c1', 'x').catch(e => e)
        expect(error).toBeInstanceOf(RpcError)
        expect(error.message).toContain('That worker has finished.')
    })

    it('reads a review and an apply', async () => {
        const { client, agent } = await ready(V2)
        agent.on('_saya/team/review', () => ({
            files: [{ path: 'a.ts', added: 3, removed: 1 }],
            diff: '--- a',
            truncated: false,
        }))
        agent.on('_saya/team/apply', () => ({ applied: true, files: ['a.ts'] }))
        expect(await client.saya.team.review('s1', 'c1')).toEqual({
            files: [{ path: 'a.ts', added: 3, removed: 1 }],
            diff: '--- a',
            truncated: false,
        })
        expect(await client.saya.team.apply('s1', 'c1')).toEqual({
            applied: true,
            files: ['a.ts'],
        })
    })
})

describe('live team data', () => {
    const wrap = (meta: unknown) => ({
        sessionId: 's1',
        update: { sessionUpdate: 'session_info_update', _meta: meta },
    })

    it('carries a worker update on session_info_update', () => {
        expect(parseSessionUpdate(wrap({ saya: { team: { worker } } })).update).toMatchObject({
            sessionUpdate: 'session_info_update',
            team: { worker: { id: 'c1', status: 'running' } },
        })
    })

    it('carries a message update and ignores a malformed one', () => {
        const message = { id: 'm1', from: 'user', to: 'c1', text: 'hi', at: 't' }
        expect(parseSessionUpdate(wrap({ saya: { team: { message } } })).update).toMatchObject({
            team: { message },
        })
        expect(parseSessionUpdate(wrap({ saya: { team: { worker: 3 } } })).update).toEqual({
            sessionUpdate: 'session_info_update',
        })
    })

    it('names the worker on a permission request', () => {
        const base = {
            sessionId: 's1',
            toolCall: { toolCallId: 't1' },
            options: [],
        }
        const asked = parsePermissionRequest({
            ...base,
            _meta: { saya: { worker: { id: 'c1', label: 'backend' } } },
        })
        expect(asked.worker).toEqual({ id: 'c1', label: 'backend' })
        expect(parsePermissionRequest(base).worker).toBeUndefined()
    })

    it('delivers the worker through the client to the handler', async () => {
        const { client, agent } = await ready(V2)
        let seen: string | undefined
        client.onPermissionRequest(request => {
            seen = request.worker?.label
            return { outcome: 'cancelled' }
        })
        agent.send({
            id: 'r1',
            method: 'session/request_permission',
            params: {
                sessionId: 's1',
                toolCall: { toolCallId: 't1' },
                options: [],
                _meta: { saya: { worker: { id: 'c1', label: 'backend' } } },
            },
        })
        await tick()
        expect(seen).toBe('backend')
    })
})
