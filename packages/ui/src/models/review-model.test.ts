import { describe, expect, it } from 'vitest'
import { INFO, INFO_V2 } from '../../test/models-fakes'
import { addFallback, draftOf, MAX_FALLBACK, moveFallback, reviewRequest } from './review-model'

describe('draftOf', () => {
    it('reads what the engine reports, with the defaults of a bare config', () => {
        expect(draftOf(INFO_V2)).toEqual({
            review: 'fast',
            escalate: '',
            fallback: ['fast'],
            auto: false,
            when: 'ask',
        })
        expect(draftOf(INFO)).toEqual({
            review: '',
            escalate: '',
            fallback: [],
            auto: false,
            when: 'ask',
        })
    })
})

describe('reviewRequest', () => {
    const base = draftOf(INFO_V2)

    it('is empty when nothing changed', () => {
        expect(reviewRequest(INFO_V2, base)).toEqual({})
    })

    it('writes only what changed, and an empty choice removes a role or the whole list', () => {
        expect(reviewRequest(INFO_V2, { ...base, review: '' })).toEqual({ roles: { review: null } })
        expect(reviewRequest(INFO_V2, { ...base, escalate: 'planner' })).toEqual({
            roles: { escalate: 'planner' },
        })
        expect(reviewRequest(INFO_V2, { ...base, fallback: [] })).toEqual({
            roles: { fallback: null },
        })
        expect(reviewRequest(INFO_V2, { ...base, fallback: ['planner', 'fast'] })).toEqual({
            roles: { fallback: ['planner', 'fast'] },
        })
    })

    it('carries the two settings only when they changed', () => {
        expect(reviewRequest(INFO_V2, { ...base, auto: true })).toEqual({
            review: { auto: 'after_changes' },
        })
        expect(reviewRequest(INFO_V2, { ...base, when: 'auto' })).toEqual({
            escalation: { when: 'auto' },
        })
    })
})

describe('the fallback list', () => {
    it('adds at the end, never twice, and never past the limit', () => {
        expect(addFallback(['a'], 'b')).toEqual(['a', 'b'])
        expect(addFallback(['a'], 'a')).toEqual(['a'])
        const full = ['a', 'b', 'c', 'd']
        expect(MAX_FALLBACK).toBe(4)
        expect(addFallback(full, 'e')).toEqual(full)
    })

    it('moves an entry up or down and stops at the ends', () => {
        expect(moveFallback(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c'])
        expect(moveFallback(['a', 'b', 'c'], 1, 1)).toEqual(['a', 'c', 'b'])
        expect(moveFallback(['a', 'b'], 0, -1)).toEqual(['a', 'b'])
        expect(moveFallback(['a', 'b'], 1, 1)).toEqual(['a', 'b'])
    })
})
