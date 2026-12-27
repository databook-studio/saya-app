import { RpcError, type SessionUpdate, type TurnEnded } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { sessionReducer } from './reducer'
import { emptySession } from './session-view'
import { turnMessageId } from './turn-error'
import type { SessionView } from './types'

const update = (view: SessionView, u: SessionUpdate) =>
    sessionReducer(view, { type: 'update', update: u })

const said = (view: SessionView, kind: 'user' | 'agent', text: string, messageId: string) =>
    update(view, {
        sessionUpdate: `${kind}_message_chunk`,
        content: { type: 'text', text },
        messageId,
    })

const ending = (view: SessionView, ended: Partial<TurnEnded> & Pick<TurnEnded, 'how'>) =>
    update(view, {
        sessionUpdate: 'session_info_update',
        ended: { reason: '', files: [], moreFiles: 0, ...ended },
    })

const notices = (view: SessionView) =>
    view.items.flatMap(i => (i.kind === 'notice' ? [[i.level, i.text]] : []))

const reopened = () => said({ ...emptySession('s1'), title: 'Tidy' }, 'user', 'tidy', 'msg-1')

describe('a replayed turn that did not finish', () => {
    it('reads as stopped, naming the files it had changed, and keeps the title', () => {
        const view = ending(said(reopened(), 'agent', 'On it', 'msg-1'), {
            how: 'cancelled',
            files: ['cart.py', 'a.py'],
            moreFiles: 3,
            messageId: 'msg-1',
        })
        expect(notices(view)).toEqual([
            ['info', 'Stopped. Files it had changed: cart.py, a.py and 3 more.'],
        ])
        expect(view.title).toBe('Tidy')
    })

    it.each([
        ['paused', '', 'info', 'Paused.'],
        ['limit', 'too many requests', 'info', 'Stopped at a limit: too many requests'],
        ['failed', 'the provider refused', 'error', 'Failed: the provider refused'],
    ] as const)('says %s', (how, reason, level, text) => {
        expect(notices(ending(reopened(), { how, reason }))).toEqual([[level, text]])
    })

    it('names the spending limit it paused at as the live chat does', () => {
        const spending = { limit: 'day', amount: 5, spent: 5.1 } as const
        const view = ending(reopened(), { how: 'paused', reason: 'x', stopped: 'cost', spending })
        expect(view.items.at(-1)).toMatchObject({
            text: 'SAYA paused: the spending limit for today is reached. $5.10 of $5.00 is spent. Nothing is lost: raise the limit, then continue.',
            limit: spending,
        })
        const bare = ending(reopened(), { how: 'paused', reason: 'x', stopped: 'cost' })
        expect(bare.items.at(-1)).toMatchObject({ limit: 'unknown' })
    })

    it('names a question that has no answer, so it can be rewound to', () => {
        const before = update(emptySession('s1'), {
            sessionUpdate: 'user_message_chunk',
            content: { type: 'text', text: 'tidy' },
        })
        const view = ending(before, { how: 'failed', messageId: 'msg-4' })
        expect(view.items[0]).toMatchObject({ kind: 'user', messageId: 'msg-4' })
    })

    it('names a turn that failed here from the error', () => {
        const sent = sessionReducer(emptySession('s1'), { type: 'prompt_sent', text: 'hi' })
        const error = new RpcError('session/prompt', -32603, 'refused', { messageId: 'msg-2' })
        const view = sessionReducer(sent, {
            type: 'prompt_failed',
            text: 'hi',
            message: 'refused',
            messageId: turnMessageId(error),
        })
        expect(view.items[0]).toMatchObject({ kind: 'user', messageId: 'msg-2' })
    })

    it('reads no name from an error without one', () => {
        expect(turnMessageId(new Error('x'))).toBeUndefined()
        expect(turnMessageId(new RpcError('m', 1, 'x', { messageId: 7 }))).toBeUndefined()
    })
})
