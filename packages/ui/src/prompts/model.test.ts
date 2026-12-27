import { describe, expect, it } from 'vitest'
import { cleanPrompts, MAX_PROMPT_TEXT_BYTES, MAX_PROMPTS, problemWith, tidy } from './model'

const prompt = (id: string, name = id, text = 'words') => ({ id, name, text })
const many = (count: number) => Array.from({ length: count }, (_, i) => prompt(`p${i}`))

describe('saved prompts', () => {
    it('keeps only well-formed prompts from whatever was stored, at most 100', () => {
        const big = 'é'.repeat(MAX_PROMPT_TEXT_BYTES)
        const raw = {
            prompts: [
                prompt('a'),
                { id: 'b', name: '', text: 'x' },
                { id: 'c', name: 'c' },
                prompt('d', 'd', big),
                prompt('a', 'again'),
                null,
                3,
            ],
        }
        expect(cleanPrompts(raw)).toEqual([prompt('a')])
        expect(cleanPrompts({ prompts: many(MAX_PROMPTS + 5) })).toHaveLength(MAX_PROMPTS)
        for (const raw of [undefined, null, 'x', [], {}, { prompts: 'no' }])
            expect(cleanPrompts(raw)).toEqual([])
    })

    it('drops control characters but keeps lines and tabs', () => {
        expect(tidy('a\r\nb\tc\u0000\u001b\u007f')).toBe('a\nb\tc')
    })

    it('says why a prompt cannot be saved', () => {
        const list = [prompt('a', 'Weekly report')]
        expect(problemWith(list, { name: ' ', text: 'x' })).toBe('Give it a name.')
        expect(problemWith(list, { name: 'x'.repeat(81), text: 'x' })).toMatch(/80/)
        expect(problemWith(list, { name: 'n', text: '  ' })).toBe('There is no text to save.')
        const long = 'x'.repeat(MAX_PROMPT_TEXT_BYTES + 1)
        expect(problemWith(list, { name: 'n', text: long })).toMatch(/16 KiB/)
        expect(problemWith(list, { name: 'weekly REPORT', text: 'x' })).toMatch(/already/)
        expect(problemWith(list, { name: 'Weekly report', text: 'x' }, 'a')).toBeUndefined()
        expect(problemWith(many(MAX_PROMPTS), { name: 'n', text: 'x' })).toMatch(/100/)
        expect(problemWith(many(MAX_PROMPTS), { name: 'n', text: 'x' }, 'p0')).toBeUndefined()
    })
})
