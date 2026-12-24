import { describe, expect, it } from 'vitest'
import { stripAnsi } from './ansi'

describe('stripAnsi', () => {
    it('removes colours, cursor moves and title sequences, keeping the words', () => {
        expect(stripAnsi('\u001b[31mred\u001b[0m and \u001b[1;32mgreen\u001b[m')).toBe(
            'red and green'
        )
        expect(stripAnsi('a\u001b[2K\u001b[1Gb')).toBe('ab')
        expect(stripAnsi('\u001b]0;title\u0007text')).toBe('text')
        expect(stripAnsi('\u001b]8;;http://x\u001b\\link\u001b]8;;\u001b\\')).toBe('link')
    })

    it('turns CRLF into a newline and leaves plain text alone', () => {
        expect(stripAnsi('one\r\ntwo\n')).toBe('one\ntwo\n')
        expect(stripAnsi('plain 100% [ok]')).toBe('plain 100% [ok]')
    })

    it('does not hang on a long run of escapes or a lone escape character', () => {
        expect(stripAnsi('\u001b'.repeat(5000) + 'x')).toBe('x')
        expect(stripAnsi('\u001b[' + '9'.repeat(100000))).toBeTypeOf('string')
    })
})
