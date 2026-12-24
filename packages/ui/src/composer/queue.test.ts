import { describe, expect, it } from 'vitest'
import { shouldAutoSend, type TurnSnap } from './queue'

const snap = (over: Partial<TurnSnap> = {}): TurnSnap => ({
    id: 's1',
    status: 'running',
    failedSeq: 0,
    stop: undefined,
    ...over,
})

describe('shouldAutoSend', () => {
    it('sends when a running turn ends normally', () => {
        expect(shouldAutoSend(snap(), snap({ status: 'idle', stop: 'end_turn' }))).toBe(true)
        expect(shouldAutoSend(snap(), snap({ status: 'idle', stop: 'max_tokens' }))).toBe(true)
    })

    it('keeps the queue when the turn failed or was cancelled', () => {
        expect(shouldAutoSend(snap(), snap({ status: 'idle', failedSeq: 1 }))).toBe(false)
        expect(shouldAutoSend(snap(), snap({ status: 'idle', stop: 'cancelled' }))).toBe(false)
        expect(
            shouldAutoSend(
                snap({ status: 'cancelling' }),
                snap({ status: 'idle', stop: 'cancelled' })
            )
        ).toBe(false)
    })

    it('does nothing unless a turn was seen running in the same chat', () => {
        expect(shouldAutoSend(undefined, snap({ status: 'idle' }))).toBe(false)
        expect(shouldAutoSend(snap({ status: 'idle' }), snap({ status: 'idle' }))).toBe(false)
        expect(shouldAutoSend(snap({ id: 's2' }), snap({ status: 'idle' }))).toBe(false)
        expect(shouldAutoSend(snap(), snap())).toBe(false)
    })
})
