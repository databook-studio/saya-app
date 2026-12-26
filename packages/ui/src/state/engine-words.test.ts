import { describe, expect, it } from 'vitest'
import { guardStop, inAppWords } from './engine-words'

const paused = (why: string) => guardStop(`stopped: ${why}`)

describe('why a turn stopped', () => {
    it.each([
        [
            'no progress for 8 of 8 turns (no progress turn recorded); resume with `saya job resume <job>` or raise limits.job.no_progress_turns',
            'SAYA paused: it was not making progress.',
            true,
        ],
        [
            'read returned the same result 3 times in a row; change approach or raise limits.job.repeat_limit',
            'SAYA paused: it kept getting the same result.',
            true,
        ],
        [
            'the job ran 900s, at its limits.job.wall_clock_seconds ceiling; raise it or finish the job',
            'SAYA paused: it reached the time limit for one go.',
            true,
        ],
        [
            'provider-reported cost reached 5 micro-USD, above limits.job.max_cost_usd; raise it or finish the job',
            'SAYA stopped: it reached the spending limit.',
            false,
        ],
        [
            'the limits.job.logical_requests backstop was reached; raise limits.job.logical_requests only if the job is healthy',
            'SAYA stopped: it reached a safety limit.',
            false,
        ],
    ])('is said in our words: %s', (why, text, resume) => {
        expect(paused(why)).toEqual({ text, resume })
    })

    it('leaves what a model writes alone', () => {
        expect(guardStop('stopped: the server was not running, so I started it.')).toBeUndefined()
        expect(guardStop('It stopped: no progress for 8 of 8 turns (x)')).toBeUndefined()
    })
})

describe('an engine error', () => {
    it.each([
        ['No provider key; run `saya config doctor` to see what is configured', 'No provider key.'],
        [
            "model `x` is not in this provider's list; /model lists it.",
            "model `x` is not in this provider's list.",
        ],
        ['The job is held. Resume with `saya job resume 3`.', 'The job is held.'],
        ['Run `saya setup` to choose a provider', 'Something went wrong.'],
        ['Cannot read /Users/a/resume; try again', 'Cannot read /Users/a/resume; try again'],
        ['saya could not write the file.', 'saya could not write the file.'],
    ])('loses its terminal commands: %s', (from, to) => {
        expect(inAppWords(from)).toBe(to)
    })
})
