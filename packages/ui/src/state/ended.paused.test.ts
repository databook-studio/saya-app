import type { TurnEnded } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { endedText } from './ended'

const paused = (over: Partial<TurnEnded>): TurnEnded => ({
    how: 'paused',
    reason: '',
    files: [],
    moreFiles: 0,
    ...over,
})

describe('a reopened chat that paused', () => {
    it('reads the reason the engine names, in the app’s words', () => {
        const line = endedText(paused({ stopped: 'wallClock', reason: 'stopped: whatever' }))
        expect(line).toBe('SAYA paused: it reached the time limit for one go.')
    })

    it('knows the words an engine saves without a reason name', () => {
        const reason =
            'stopped: read returned the same result 4 times in a row; change approach or raise ' +
            'limits.job.repeat_limit'
        expect(endedText(paused({ reason, files: ['a.txt'] }))).toBe(
            'SAYA paused: it kept getting the same result. Files it had changed: a.txt.'
        )
    })

    it('shows other words without the terminal’s commands', () => {
        const reason = 'stopped: something new happened. Run `saya job show` to see it.'
        expect(endedText(paused({ reason }))).toBe('Paused: something new happened.')
    })

    it('leaves a failed turn’s reason alone', () => {
        expect(endedText(paused({ how: 'failed', reason: 'no credit left' }))).toBe(
            'Failed: no credit left'
        )
    })
})
