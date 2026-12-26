import type { SpendingNotice } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { REPORT } from '../../test/spending-report'
import { emptySession } from '../state/session-view'
import { sessionReducer } from '../state/reducer'
import { stillTrue, withNote, withoutNote } from './notes'

const common = { sessionId: 's1', message: '' }
const near: SpendingNotice = {
    ...common,
    kind: 'near',
    limit: 'day',
    amount: 5,
    spent: 4,
    estimated: false,
}
const model = (name: string, kind: 'noPrice' | 'noUsage' = 'noPrice'): SpendingNotice => ({
    ...common,
    kind,
    provider: 'p',
    model: name,
})

describe('what was said about spending', () => {
    it('is kept once for each thing, and never piles up', () => {
        let notes = withNote(withNote({}, near), { ...near, spent: 4.5 })
        expect(notes.s1).toEqual([{ ...near, spent: 4.5 }])
        for (let i = 0; i < 50; i++) notes = withNote(notes, model(`m${i}`))
        expect(notes.s1).toHaveLength(4)
        expect(withoutNote(withNote({}, near), 's1', 'near day').s1).toEqual([])
    })

    it('stays, unchanged, only while it holds', () => {
        const kept = stillTrue([near], REPORT)
        expect(kept[0]).toBe(near)
        const limits = { ...REPORT.limits, day: { ...REPORT.limits.day, state: 'ok' as const } }
        expect(stillTrue([near], { ...REPORT, limits })).toEqual([])
        expect(stillTrue([model('new-model'), model('my-model')], REPORT)).toEqual([
            model('new-model'),
        ])
        // A price does not help where the provider reports nothing.
        expect(stillTrue([model('my-model', 'noUsage')], REPORT)).toHaveLength(1)
        const free = { layer: 'user' as const, editable: true }
        const none = { ...REPORT, limits: { chat: free, day: free, month: free } }
        expect(stillTrue([near, model('new-model')], none)).toEqual([])
    })
})

describe('a chat read back after a limit paused it', () => {
    it('can still be carried on, though the engine no longer names the limit', () => {
        const update = {
            sessionUpdate: 'session_info_update' as const,
            ended: {
                how: 'paused' as const,
                reason: 'Stopped: the cost limit was reached.',
                stopped: 'cost' as const,
                files: [],
                moreFiles: 0,
            },
        }
        const view = sessionReducer(emptySession('s1'), { type: 'update', update })
        expect(view.items.at(-1)).toMatchObject({ kind: 'notice', limit: 'unknown' })
    })
})
