import { describe, expect, it } from 'vitest'
import { fileContext, readTextFile, textAttachment, type AttachLimits } from './file-attach'

const limits: AttachLimits = { maxItems: 3, maxItemBytes: 1024, maxTotalBytes: 4096 }
const bytes = (text: string) => new TextEncoder().encode(text)
const add = (name: string, text: string) =>
    textAttachment(name, bytes(text).length, bytes(text), [], limits)
const error = (result: ReturnType<typeof add>) => ('error' in result ? result.error : undefined)

describe('textAttachment', () => {
    it('keeps a text file whole and labels it for the model', () => {
        const result = add('main.rs', 'fn main() {}\n')
        if (!('ok' in result)) throw new Error('expected a file')
        expect(result.ok).toMatchObject({ name: 'main.rs', size: 13, cut: false })
        expect(fileContext(result.ok)).toEqual({
            kind: 'text',
            label: 'main.rs',
            language: 'rs',
            text: 'fn main() {}\n',
        })
    })

    it('cuts a long file at the engine limit, never inside a character, and says so', () => {
        const result = add('long.txt', 'é'.repeat(2000))
        if (!('ok' in result)) throw new Error('expected a file')
        expect(result.ok.cut).toBe(true)
        expect(bytes(result.ok.text).length).toBeLessThanOrEqual(1024)
        expect(result.ok.text).not.toContain('\uFFFD')
        expect(fileContext(result.ok).label).toBe('long.txt (first 1 KB of 4 KB)')
    })

    it('refuses binary files, PDFs, empty and oversized files, each with a reason', () => {
        expect(error(add('a.bin', 'ab\0cd'))).toBe('a.bin is not a text file.')
        const latin1 = new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x20])
        expect(error(textAttachment('b.txt', 5, latin1, [], limits))).toBe(
            'b.txt is not a text file.'
        )
        expect(error(add('doc.pdf', 'text'))).toBe(
            'doc.pdf was not attached: this engine cannot read PDF files.'
        )
        expect(error(add('doc', '%PDF-1.7 ...'))).toBe(
            'doc was not attached: this engine cannot read PDF files.'
        )
        expect(error(add('e.txt', ''))).toBe('e.txt is empty.')
        expect(error(textAttachment('huge.log', 6 * 1024 * 1024, bytes('x'), [], limits))).toBe(
            'huge.log is too large to attach (over 5 MB).'
        )
    })

    it('says how to add an image that arrived as a file to read', () => {
        expect(error(add('shot.PNG', '\0'))).toBe(
            'shot.PNG is an image: add it with "Attach files" or paste it.'
        )
    })

    it('bounds how many files and how much text one message holds', () => {
        const kept = [1, 2, 3].map(i => {
            const r = add(`${i}.txt`, 'x')
            if (!('ok' in r)) throw new Error('expected a file')
            return r.ok
        })
        expect(error(textAttachment('4.txt', 1, bytes('x'), kept, limits))).toBe(
            '4.txt was not attached: 3 files at most in one message.'
        )
        const big = [{ ...kept[0]!, text: 'x'.repeat(3500) }]
        expect(error(textAttachment('5.txt', 2000, bytes('y'.repeat(2000)), big, limits))).toBe(
            '5.txt was not attached: there is too much text for one message.'
        )
    })

    it('reads a picked file', async () => {
        const result = await readTextFile(new File(['hello'], 'hi.md'), [], limits)
        expect('ok' in result && result.ok.text).toBe('hello')
    })
})
