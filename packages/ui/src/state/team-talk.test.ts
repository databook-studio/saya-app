import { describe, expect, it } from 'vitest'
import {
    MAX_TALK,
    emptyTalk,
    failPending,
    markSeen,
    unreadFor,
    withMessage,
    withMessages,
    withPending,
    type TalkMap,
} from './team-talk'

const msg = (
    id: string,
    from: string,
    to: string,
    text = id,
    at = `2026-12-15T10:00:0${id.replace(/\D/g, '')}Z`
) => ({
    id,
    from,
    to,
    text,
    at,
})
const S = 's1'

describe('team talk: messages', () => {
    it('adds a live message once, newest last', () => {
        let t: TalkMap = {}
        t = withMessage(t, S, msg('1', 'lead', 'w1'))
        t = withMessage(t, S, msg('2', 'w1', 'lead'))
        t = withMessage(t, S, msg('2', 'w1', 'lead'))
        expect((t[S] ?? emptyTalk).messages.map(m => m.id)).toEqual(['1', '2'])
    })

    it('keeps the newest 200', () => {
        let t: TalkMap = {}
        for (let i = 0; i < MAX_TALK + 5; i++)
            t = withMessage(t, S, {
                ...msg('x', 'lead', 'w1'),
                id: `m${i}`,
                at: `2026-12-15T10:00:00.${String(i).padStart(3, '0')}Z`,
            })
        const ids = (t[S] ?? emptyTalk).messages.map(m => m.id)
        expect(ids).toHaveLength(MAX_TALK)
        expect(ids[0]).toBe('m5')
        expect(ids.at(-1)).toBe(`m${MAX_TALK + 4}`)
    })

    it('merges a fetched list with live messages, by id and by time', () => {
        let t: TalkMap = withMessage({}, S, msg('3', 'w1', 'lead'))
        t = withMessages(t, S, [
            msg('1', 'lead', 'w1'),
            msg('2', 'w1', 'w2'),
            msg('3', 'w1', 'lead'),
        ])
        expect((t[S] ?? emptyTalk).messages.map(m => m.id)).toEqual(['1', '2', '3'])
    })
})

describe("team talk: the user's pending messages", () => {
    it('settles a pending message when the engine reports it', () => {
        let t = withPending({}, S, { id: 'p1', to: 'w1', text: 'hi' })
        expect((t[S] ?? emptyTalk).pending).toHaveLength(1)
        t = withMessage(t, S, msg('1', 'user', 'w1', 'hi'))
        expect((t[S] ?? emptyTalk).pending).toHaveLength(0)
        expect((t[S] ?? emptyTalk).messages).toHaveLength(1)
    })

    it('settles only the oldest of two identical pending messages', () => {
        let t = withPending({}, S, { id: 'p1', to: 'w1', text: 'hi' })
        t = withPending(t, S, { id: 'p2', to: 'w1', text: 'hi' })
        t = withMessage(t, S, msg('1', 'user', 'w1', 'hi'))
        expect((t[S] ?? emptyTalk).pending.map(p => p.id)).toEqual(['p2'])
    })

    it('does not settle on another sender, worker or text', () => {
        let t = withPending({}, S, { id: 'p1', to: 'w1', text: 'hi' })
        t = withMessage(t, S, msg('1', 'lead', 'w1', 'hi'))
        t = withMessage(t, S, msg('2', 'user', 'w2', 'hi'))
        t = withMessage(t, S, msg('3', 'user', 'w1', 'other'))
        expect((t[S] ?? emptyTalk).pending).toHaveLength(1)
    })

    it("keeps a refused message with the engine's sentence", () => {
        let t = withPending({}, S, { id: 'p1', to: 'w1', text: 'hi' })
        t = failPending(t, S, 'p1', 'That worker has finished.')
        expect((t[S] ?? emptyTalk).pending[0]).toMatchObject({ error: 'That worker has finished.' })
    })
})

describe('team talk: unread', () => {
    it('counts what a worker said since the timeline was last seen', () => {
        let t: TalkMap = {}
        t = withMessage(t, S, msg('1', 'w1', 'lead'))
        t = withMessage(t, S, msg('2', 'w2', 'w1'))
        t = withMessage(t, S, msg('3', 'lead', 'w1'))
        t = withMessage(t, S, msg('4', 'user', 'w1'))
        expect(unreadFor(t[S], 'w1')).toBe(1)
        expect(unreadFor(t[S], 'w2')).toBe(1)
        t = markSeen(t, S)
        expect(unreadFor(t[S], 'w1')).toBe(0)
        t = withMessage(t, S, msg('5', 'w1', 'w2'))
        expect(unreadFor(t[S], 'w1')).toBe(1)
        expect(unreadFor(undefined, 'w1')).toBe(0)
    })
})
