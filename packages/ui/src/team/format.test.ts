import { describe, expect, it } from 'vitest'
import {
    elapsedLabel,
    filesSummary,
    modelChip,
    STATUS_LABEL,
    tokensLabel,
    utf8Bytes,
} from './format'

describe('team formatting', () => {
    it('writes elapsed time in the two largest units', () => {
        expect(elapsedLabel(0)).toBe('0s')
        expect(elapsedLabel(42_900)).toBe('42s')
        expect(elapsedLabel(65_000)).toBe('1m 05s')
        expect(elapsedLabel(3_725_000)).toBe('1h 02m')
        expect(elapsedLabel(-5)).toBe('0s')
    })

    it('names the model a worker runs on as provider/model', () => {
        expect(modelChip({ provider: 'openai', model: 'gpt-x-mini', profile: 'fast' })).toBe(
            'openai/gpt-x-mini'
        )
        expect(modelChip({ model: 'gpt-x-mini' })).toBe('gpt-x-mini')
        expect(modelChip({ profile: 'fast' })).toBe('fast')
        expect(modelChip({})).toBeUndefined()
    })

    it('shows the first five files and how many more', () => {
        const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g']
        expect(filesSummary(files)).toEqual({ shown: ['a', 'b', 'c', 'd', 'e'], more: 2 })
        expect(filesSummary(['a'])).toEqual({ shown: ['a'], more: 0 })
        expect(filesSummary([])).toEqual({ shown: [], more: 0 })
    })

    it('counts bytes, not characters, as the engine limit does', () => {
        expect(utf8Bytes('abc')).toBe(3)
        expect(utf8Bytes('é')).toBe(2)
        expect(utf8Bytes('日本')).toBe(6)
    })

    it('has a word for every status', () => {
        expect(Object.keys(STATUS_LABEL).sort()).toEqual(
            [
                'cancelled',
                'done',
                'failed',
                'paused',
                'queued',
                'running',
                'waiting_approval',
            ].sort()
        )
    })

    it('writes token use compactly, and nothing when none was reported', () => {
        expect(tokensLabel({ input: 12_300, output: 1100 })).toBe('12.3k in · 1.1k out')
        expect(tokensLabel({ input: 950, output: 0 })).toBe('950 in · 0 out')
        expect(tokensLabel({ input: 1_250_000, output: 40_000 })).toBe('1.3M in · 40k out')
        expect(tokensLabel(undefined)).toBeUndefined()
    })
})
