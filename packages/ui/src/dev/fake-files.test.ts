import { describe, expect, it } from 'vitest'
import { searchFakeFiles } from './fake-files'

describe('searchFakeFiles', () => {
    it('lists files for an empty query, capped at the limit', () => {
        expect(searchFakeFiles('', 5)).toHaveLength(5)
    })

    it('matches letters in order and ranks file-name hits first', () => {
        const found = searchFakeFiles('plan', 50)
        expect(found[0]).toBe('launch/plan.md')
        expect(searchFakeFiles('lnchpln', 50)).toContain('launch/plan.md')
        expect(searchFakeFiles('zzz', 50)).toEqual([])
    })
})
