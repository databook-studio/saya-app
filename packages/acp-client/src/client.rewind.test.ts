import { describe, expect, it } from 'vitest'
import { CapabilityError, ProtocolError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'

const withRewind = {
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: {
            saya: {
                forkSession: { messageIds: 'msg-<n>' },
                rewind: { scopes: ['conversation', 'files', 'both'] },
            },
        },
    },
}

describe('message ids, fork and rewind', () => {
    it('reads what the engine advertises', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withRewind)
        const init = await client.initialize()
        expect(init.capabilities.saya.forkSession).toEqual({ messageIds: 'msg-<n>' })
        expect(init.capabilities.saya.rewind).toEqual({
            scopes: ['conversation', 'files', 'both'],
        })
    })

    it('does not call either method when it was not advertised', async () => {
        const { client, agent } = await ready()
        await expect(client.saya.forkSession('s1')).rejects.toBeInstanceOf(CapabilityError)
        await expect(
            client.saya.rewind({ sessionId: 's1', messageId: 'msg-1', scope: 'both', dryRun: true })
        ).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/forkSession')).toEqual([])
        expect(sent(agent, '_saya/rewind')).toEqual([])
    })

    it('forks up to a message and returns the new session', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withRewind)
        agent.on('_saya/forkSession', () => ({ sessionId: 'fork-1', configOptions: [] }))
        await client.initialize()
        const forked = await client.saya.forkSession('s1', 'msg-1')
        expect(sent(agent, '_saya/forkSession')[0]?.params).toEqual({
            sessionId: 's1',
            messageId: 'msg-1',
        })
        expect(forked).toEqual({ sessionId: 'fork-1', configOptions: [] })
    })

    it('forks the whole conversation when no message is named', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withRewind)
        agent.on('_saya/forkSession', () => ({ sessionId: 'fork-2', configOptions: [] }))
        await client.initialize()
        await client.saya.forkSession('s1')
        expect(sent(agent, '_saya/forkSession')[0]?.params).toEqual({ sessionId: 's1' })
    })

    it('rewinds with a scope and a dry-run flag and parses the answer', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withRewind)
        agent.on('_saya/rewind', () => ({
            dryRun: true,
            turnsRemoved: 1,
            files: ['out.txt'],
            skipped: [],
        }))
        await client.initialize()
        const result = await client.saya.rewind({
            sessionId: 's1',
            messageId: 'msg-1',
            scope: 'files',
            dryRun: true,
        })
        expect(sent(agent, '_saya/rewind')[0]?.params).toEqual({
            sessionId: 's1',
            messageId: 'msg-1',
            scope: 'files',
            dryRun: true,
        })
        expect(result).toEqual({ dryRun: true, turnsRemoved: 1, files: ['out.txt'], skipped: [] })
    })

    it('refuses a scope the engine did not advertise, without sending it', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({
            ...withRewind,
            agentCapabilities: {
                ...withRewind.agentCapabilities,
                _meta: { saya: { rewind: { scopes: ['conversation'] } } },
            },
        }))
        await client.initialize()
        await expect(
            client.saya.rewind({
                sessionId: 's1',
                messageId: 'msg-1',
                scope: 'files',
                dryRun: true,
            })
        ).rejects.toBeInstanceOf(CapabilityError)
        expect(sent(agent, '_saya/rewind')).toEqual([])
    })

    it('rejects a malformed rewind answer', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => withRewind)
        agent.on('_saya/rewind', () => ({ dryRun: true }))
        await client.initialize()
        await expect(
            client.saya.rewind({ sessionId: 's1', messageId: 'msg-1', scope: 'both', dryRun: true })
        ).rejects.toBeInstanceOf(ProtocolError)
    })

    it('states the turn a prompt recorded', async () => {
        const { client, agent } = await ready()
        agent.on('session/prompt', () => ({
            stopReason: 'end_turn',
            _meta: { saya: { messageId: 'msg-3' } },
        }))
        const result = await client.prompt('s1', 'hi')
        expect(result.messageId).toBe('msg-3')
    })

    it('keeps the message id of a replayed message', async () => {
        const { client, agent } = await ready()
        const seen: unknown[] = []
        client.onEvent(e => e.type === 'session_update' && seen.push(e.update))
        agent.send({
            method: 'session/update',
            params: {
                sessionId: 's1',
                update: {
                    sessionUpdate: 'user_message_chunk',
                    content: { type: 'text', text: 'q' },
                    _meta: { saya: { messageId: 'msg-2' } },
                },
            },
        })
        await new Promise(r => setTimeout(r, 20))
        expect(seen[0]).toMatchObject({ sessionUpdate: 'user_message_chunk', messageId: 'msg-2' })
    })
})
