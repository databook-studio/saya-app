import { describe, expect, it } from 'vitest'
import { needingYou, newAlerts, type AlertInput } from './alerts'

const at = (over: Partial<AlertInput> = {}): AlertInput => ({
    activeId: 'a',
    unread: {},
    needsYou: new Set(),
    ...over,
})

describe('newAlerts', () => {
    it('alerts once when an approval appears in a chat that is not in view', () => {
        const prev = at()
        const next = at({ needsYou: new Set(['b']) })
        expect(newAlerts(prev, next)).toEqual([{ kind: 'approval', sessionId: 'b' }])
        expect(newAlerts(next, next)).toEqual([])
    })

    it('does not alert for the chat the user is looking at', () => {
        expect(newAlerts(at(), at({ needsYou: new Set(['a']) }))).toEqual([])
    })

    it('alerts when a background turn finishes or fails, not when the user stopped it', () => {
        expect(newAlerts(at(), at({ unread: { b: 'done' } }))).toEqual([
            { kind: 'finished', sessionId: 'b', outcome: 'done' },
        ])
        expect(newAlerts(at(), at({ unread: { b: 'failed' } }))).toEqual([
            { kind: 'finished', sessionId: 'b', outcome: 'failed' },
        ])
        expect(newAlerts(at(), at({ unread: { b: 'stopped' } }))).toEqual([])
    })
})

describe('a question from the agent', () => {
    it('alerts as a question, once, in a chat that is not in view', () => {
        const next = at({ needsYou: new Set(['b']), asking: new Set(['b']) })
        expect(newAlerts(at(), next)).toEqual([{ kind: 'question', sessionId: 'b' }])
        expect(newAlerts(next, next)).toEqual([])
    })

    it('alerts when a question arrives in a chat that already waits for an approval', () => {
        const prev = at({ needsYou: new Set(['b']) })
        const next = at({ needsYou: new Set(['b']), asking: new Set(['b']) })
        expect(newAlerts(prev, next)).toEqual([{ kind: 'question', sessionId: 'b' }])
    })

    it('does not alert for the chat in view', () => {
        const next = at({ needsYou: new Set(['a']), asking: new Set(['a']) })
        expect(newAlerts(at(), next)).toEqual([])
    })
})

describe('a second chat in view (split view)', () => {
    it('is not alerted about and not counted, like the chat in view', () => {
        const prev = at({ alsoVisible: 'b' })
        const next = at({ alsoVisible: 'b', needsYou: new Set(['b', 'c']) })
        expect(newAlerts(prev, next)).toEqual([{ kind: 'approval', sessionId: 'c' }])
        expect(needingYou(next)).toEqual(['c'])
    })
})

describe('needingYou', () => {
    it('counts each chat once, approvals and unread together, never the one in view', () => {
        const input = at({
            needsYou: new Set(['b', 'c']),
            unread: { b: 'done', d: 'failed', a: 'done' },
        })
        expect(needingYou(input).sort()).toEqual(['b', 'c', 'd'])
    })
})
