import { describe, expect, it } from 'vitest'
import { sessionReducer } from './reducer'
import { emptySession } from './session-view'
import { chatStatus } from './status'

const base = emptySession('s', '/w')
const running = sessionReducer(base, { type: 'prompt_sent', text: 'hi' })

describe('chatStatus', () => {
    it('is idle for a chat that has nothing to report, and for one that is not open', () => {
        expect(chatStatus(base, { needsYou: false, active: false })).toBe('idle')
        expect(chatStatus(undefined, { needsYou: false, active: false })).toBe('idle')
    })

    it('is running while a turn is in flight, also while stopping, in any chat', () => {
        expect(chatStatus(running, { needsYou: false, active: false })).toBe('running')
        expect(chatStatus(running, { needsYou: false, active: true })).toBe('running')
        const stopping = sessionReducer(running, { type: 'cancel_requested' })
        expect(chatStatus(stopping, { needsYou: false, active: false })).toBe('running')
    })

    it('needs you when an approval waits in a chat that is not in view, ahead of running', () => {
        expect(chatStatus(running, { needsYou: true, active: false })).toBe('needs_you')
        expect(chatStatus(running, { needsYou: true, active: true })).toBe('running')
    })

    it('reports how a turn ended only for a chat the user has not looked at since', () => {
        for (const kind of ['done', 'failed', 'stopped'] as const) {
            const view = sessionReducer(base, { type: 'unread', kind })
            expect(chatStatus(view, { needsYou: false, active: false })).toBe(
                kind === 'done' ? 'unread' : kind
            )
            expect(chatStatus(view, { needsYou: false, active: true })).toBe('idle')
        }
    })

    it('clears the unread mark when seen, and when the user sends again', () => {
        const unread = sessionReducer(base, { type: 'unread', kind: 'failed' })
        expect(sessionReducer(unread, { type: 'seen' }).unread).toBeUndefined()
        expect(
            sessionReducer(unread, { type: 'prompt_sent', text: 'again' }).unread
        ).toBeUndefined()
    })
})
