import { describe, expect, it } from 'vitest'
import { leftOut, leftOutText } from './left-out'

const many = (...names: string[]) => names.map(name => leftOut(name, '4 documents at most.'))

describe('leftOutText', () => {
    it('names one file and says why', () => {
        expect(leftOutText(many('deck.pptx'))).toBe(
            'deck.pptx was not attached: 4 documents at most.'
        )
    })

    it('names several with the same reason once', () => {
        expect(leftOutText(many('a.pdf', 'b.pdf'))).toBe(
            'a.pdf and b.pdf were not attached: 4 documents at most.'
        )
        expect(leftOutText(many('a', 'b', 'c', 'd', 'e', 'f', 'g'))).toBe(
            'a, b, c, d and 3 more were not attached: 4 documents at most.'
        )
    })

    it('keeps different reasons apart, and counts the rest when there are many', () => {
        const other = (name: string) => ({ name, error: `${name} is empty.` })
        expect(leftOutText([other('x.txt'), ...many('a.pdf')])).toBe(
            'x.txt is empty. a.pdf was not attached: 4 documents at most.'
        )
        expect(leftOutText(['1', '2', '3', '4', '5'].map(other))).toBe(
            '1 is empty. 2 is empty. 3 is empty. 2 more files were not attached.'
        )
    })

    it('writes hidden characters of a name out', () => {
        expect(leftOutText(many('a\u202efdp.exe'))).toContain('a⟨U+202E⟩fdp.exe')
    })
})
