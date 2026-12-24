import { describe, expect, it } from 'vitest'
import { sessionReducer, type SessionAction } from './reducer'
import { emptySession } from './session-view'

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))
const say = (text: string, messageId?: string): SessionAction => ({
    type: 'update',
    update: {
        sessionUpdate: 'agent_message_chunk',
        content: { type: 'text', text },
        ...(messageId ? { messageId } : {}),
    },
})
const heard = (text: string, messageId?: string): SessionAction => ({
    type: 'update',
    update: {
        sessionUpdate: 'user_message_chunk',
        content: { type: 'text', text },
        ...(messageId ? { messageId } : {}),
    },
})

describe('message ids in the transcript', () => {
    it('stamps the turn a prompt recorded on its question and answer', () => {
        const view = build(
            { type: 'prompt_sent', text: 'one' },
            say('first'),
            { type: 'prompt_done', stopReason: 'end_turn', messageId: 'msg-1' },
            { type: 'prompt_sent', text: 'two' },
            say('second'),
            { type: 'prompt_done', stopReason: 'end_turn', messageId: 'msg-2' }
        )
        expect(
            view.items.map(i => (i.kind === 'user' || i.kind === 'agent' ? i.messageId : '-'))
        ).toEqual(['msg-1', 'msg-1', 'msg-2', 'msg-2'])
    })

    it('leaves a turn unmarked when the engine named none', () => {
        const view = build({ type: 'prompt_sent', text: 'one' }, say('first'), {
            type: 'prompt_done',
            stopReason: 'end_turn',
        })
        expect(view.items.every(i => !('messageId' in i && i.messageId))).toBe(true)
    })

    it('does not mark a cancelled turn that was never recorded under an older id', () => {
        const view = build(
            { type: 'prompt_sent', text: 'one' },
            say('first'),
            { type: 'prompt_done', stopReason: 'end_turn', messageId: 'msg-1' },
            { type: 'prompt_sent', text: 'two' },
            { type: 'prompt_done', stopReason: 'cancelled' }
        )
        expect(view.items[2]).toMatchObject({ kind: 'user', text: 'two' })
        expect(view.items[2]).not.toHaveProperty('messageId')
        expect(view.items[0]).toMatchObject({ messageId: 'msg-1' })
    })

    it('reads the ids of replayed history', () => {
        const view = build(
            heard('q1', 'msg-1'),
            say('a1', 'msg-1'),
            heard('q2', 'msg-2'),
            say('a2', 'msg-2')
        )
        expect(view.items).toMatchObject([
            { kind: 'user', messageId: 'msg-1' },
            { kind: 'agent', messageId: 'msg-1' },
            { kind: 'user', messageId: 'msg-2' },
            { kind: 'agent', messageId: 'msg-2' },
        ])
    })
})
