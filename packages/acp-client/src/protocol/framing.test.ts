import { describe, expect, it } from 'vitest'
import { LimitError } from './errors'
import { encodeFrame, LineSplitter, MAX_LINE_BYTES, utf8Length } from './framing'

describe('utf8Length', () => {
    it('counts bytes, not characters', () => {
        expect(utf8Length('abc')).toBe(3)
        expect(utf8Length('é')).toBe(2)
        expect(utf8Length('€')).toBe(3)
        expect(utf8Length('😀')).toBe(4)
        expect(utf8Length('\ud800')).toBe(3) // lone surrogate encodes as U+FFFD
    })
})

describe('encodeFrame', () => {
    it('serialises to a single line without a newline', () => {
        const line = encodeFrame({ jsonrpc: '2.0', method: 'x', params: { text: 'a\nb' } })
        expect(line).not.toContain('\n')
        expect(JSON.parse(line)).toEqual({ jsonrpc: '2.0', method: 'x', params: { text: 'a\nb' } })
    })

    it('refuses a frame over the byte limit', () => {
        const big = { jsonrpc: '2.0', method: 'x', params: 'é'.repeat(10) }
        expect(() => encodeFrame(big, 20)).toThrow(LimitError)
        expect(() => encodeFrame(big, 1000)).not.toThrow()
    })

    it('defaults to the engine limit of 1 MiB', () => {
        expect(MAX_LINE_BYTES).toBe(1024 * 1024)
    })
})

describe('LineSplitter', () => {
    it('splits complete lines and keeps the partial tail', () => {
        const splitter = new LineSplitter(100)
        expect(splitter.push('{"a":1}\n{"b"')).toEqual({ lines: ['{"a":1}'], oversized: 0 })
        expect(splitter.push(':2}\n')).toEqual({ lines: ['{"b":2}'], oversized: 0 })
    })

    it('strips carriage returns and skips empty lines', () => {
        const splitter = new LineSplitter(100)
        expect(splitter.push('a\r\n\n\nb\n').lines).toEqual(['a', 'b'])
    })

    it('discards a line that exceeds the cap, reports it once, and resumes after it', () => {
        const splitter = new LineSplitter(10)
        const first = splitter.push('x'.repeat(30))
        expect(first).toEqual({ lines: [], oversized: 0 })
        const second = splitter.push('x'.repeat(30) + '\nok\n')
        expect(second).toEqual({ lines: ['ok'], oversized: 1 })
    })

    it('rejects a complete line that is over the cap in bytes', () => {
        const splitter = new LineSplitter(5)
        const out = splitter.push('éééé\nab\n')
        expect(out).toEqual({ lines: ['ab'], oversized: 1 })
    })

    it('keeps the buffered tail bounded', () => {
        const splitter = new LineSplitter(10)
        for (let i = 0; i < 1000; i += 1) splitter.push('y'.repeat(100))
        expect(splitter.pendingChars).toBeLessThanOrEqual(10)
    })

    it('flush returns an unterminated final line', () => {
        const splitter = new LineSplitter(100)
        splitter.push('{"a":1}')
        expect(splitter.flush()).toEqual({ lines: ['{"a":1}'], oversized: 0 })
        expect(splitter.flush()).toEqual({ lines: [], oversized: 0 })
    })

    it('flush reports an unterminated oversize line', () => {
        const splitter = new LineSplitter(5)
        splitter.push('xxxxxxxxxx')
        expect(splitter.flush()).toEqual({ lines: [], oversized: 1 })
    })
})
