import { describe, expect, it } from 'vitest'
import { baseName, bound, cx, formatTokens, relativeTime } from './format'

describe('format', () => {
    it('formats token counts', () => {
        expect(formatTokens(999)).toBe('999')
        expect(formatTokens(18_400)).toBe('18.4k')
        expect(formatTokens(1_500)).toBe('1.5k')
        expect(formatTokens(200_000)).toBe('200k')
        expect(formatTokens(2_000_000)).toBe('2M')
    })

    it('takes the last path segment on either separator', () => {
        expect(baseName('/work/notes')).toBe('notes')
        expect(baseName('C:\\Users\\me\\docs\\')).toBe('docs')
        expect(baseName('/')).toBe('/')
    })

    it('bounds text and says when it cut', () => {
        expect(bound('abc', 5)).toEqual({ text: 'abc', cut: false })
        expect(bound('abcdef', 3)).toEqual({ text: 'abc', cut: true })
    })

    it('labels recency', () => {
        const now = Date.parse('2026-01-01T12:00:00Z')
        expect(relativeTime(undefined, now)).toBe('')
        expect(relativeTime('nope', now)).toBe('')
        expect(relativeTime('2026-01-01T11:59:50Z', now)).toBe('Just now')
        expect(relativeTime('2026-01-01T11:30:00Z', now)).toBe('30 min ago')
        expect(relativeTime('2026-01-01T09:00:00Z', now)).toBe('3 h ago')
        expect(relativeTime('2025-12-30T12:00:00Z', now)).toBe('2 d ago')
    })

    it('joins class names, skipping falsy parts', () => {
        expect(cx('a', false, undefined, 'b')).toBe('a b')
    })
})
