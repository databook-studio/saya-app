import { describe, expect, it } from 'vitest'
import { sent, setup } from '../test/support/client-setup'
import { INIT_RESULT } from '../test/support/test-agent'
import { CapabilityError, RpcError } from './protocol/errors'
import { parsePromptResult } from './protocol/results'

async function engine(remove = true) {
    const ctx = setup()
    ctx.agent.on('initialize', () => ({
        ...INIT_RESULT,
        agentCapabilities: {
            ...INIT_RESULT.agentCapabilities,
            sessionCapabilities: { list: {}, close: {}, ...(remove ? { delete: {} } : {}) },
        },
    }))
    const row = (sessionId: string) => ({ sessionId, cwd: '/w' })
    ctx.agent.on('session/list', params => {
        const { cursor } = params as { cursor?: string }
        return cursor ? { sessions: [row('old')] } : { sessions: [row('new')], nextCursor: 'c1' }
    })
    ctx.agent.on('session/delete', () => ({}))
    await ctx.client.initialize()
    return ctx
}

describe('saved sessions', () => {
    it('reads one page at a time, and says where the next starts', async () => {
        const { client, agent } = await engine()
        const first = await client.sessionPage({ cwd: '/w' })
        expect(first).toEqual({ sessions: [{ sessionId: 'new', cwd: '/w' }], nextCursor: 'c1' })
        const second = await client.sessionPage({ cwd: '/w', cursor: first.nextCursor! })
        expect(second).toEqual({ sessions: [{ sessionId: 'old', cwd: '/w' }] })
        expect(sent(agent, 'session/list').map(f => f.params)).toEqual([
            { cwd: '/w' },
            { cwd: '/w', cursor: 'c1' },
        ])
    })

    it('deletes, forcing only when told to', async () => {
        const { client, agent } = await engine()
        await client.deleteSession('s1')
        await client.deleteSession('s2', { force: true })
        expect(sent(agent, 'session/delete').map(f => f.params)).toEqual([
            { sessionId: 's1' },
            { sessionId: 's2', _meta: { saya: { force: true } } },
        ])
        expect(client.capabilities?.sessions.delete).toBe(true)
    })

    it('passes on why a delete was refused', async () => {
        const { client, agent } = await engine()
        agent.on('session/delete', () => {
            throw new RpcError('session/delete', -32602, 'it is running', { reason: 'running' })
        })
        await expect(client.deleteSession('s1')).rejects.toMatchObject({
            data: { reason: 'running' },
        })
    })

    it('does not ask an engine that cannot delete', async () => {
        const { client, agent } = await engine(false)
        await expect(client.deleteSession('s1')).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, 'session/delete')).toHaveLength(0)
    })
})

describe('why a turn stopped', () => {
    const result = (stopped: unknown) =>
        parsePromptResult({ stopReason: 'end_turn', _meta: { saya: { stopped } } })

    it('reads the reason, and drops one it does not know', () => {
        expect(result({ reason: 'repeating' }).stopped).toBe('repeating')
        expect(result({ reason: 'sunspots' }).stopped).toBeUndefined()
        expect(result('nonsense').stopped).toBeUndefined()
    })
})
