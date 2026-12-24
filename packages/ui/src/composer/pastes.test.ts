import { describe, expect, it } from 'vitest'
import { MAX_PROMPT_BYTES } from '../state/limits'
import {
    LARGE_PASTE_CHARS,
    MAX_PASTES,
    isLargePaste,
    pasteBlock,
    pasteLabel,
    pasteRefusal,
} from './pastes'

describe('pastes', () => {
    it('treats text over 2,000 characters as large, and shorter text as ordinary typing', () => {
        expect(LARGE_PASTE_CHARS).toBe(2000)
        expect(isLargePaste('x'.repeat(2000))).toBe(false)
        expect(isLargePaste('x'.repeat(2001))).toBe(true)
    })

    it('goes to the engine as one text block that says what it is and keeps the text whole', () => {
        const block = pasteBlock('line one\nline two')
        expect(block).toEqual({
            type: 'text',
            text: 'Pasted text (17 characters):\n\nline one\nline two',
        })
    })

    it('is labelled by its size, not its content', () => {
        expect(pasteLabel('x'.repeat(3412))).toBe('Pasted text · 3.4k characters')
        expect(pasteLabel('x'.repeat(2100))).toBe('Pasted text · 2.1k characters')
    })

    it('refuses a paste when too many wait or the whole prompt would pass the engine limit', () => {
        const big = 'x'.repeat(3000)
        expect(pasteRefusal([], '', big)).toBeUndefined()
        const many = Array.from({ length: MAX_PASTES }, () => big)
        expect(pasteRefusal(many, '', big)).toMatch(/up to 5/i)
        const near = 'y'.repeat(MAX_PROMPT_BYTES - 100)
        expect(pasteRefusal([], near, big)).toMatch(/too large/i)
        // Multi-byte text counts in bytes, as the engine does.
        const wide = '€'.repeat(Math.ceil(MAX_PROMPT_BYTES / 3) + 10)
        expect(pasteRefusal([], '', wide)).toMatch(/too large/i)
    })
})
