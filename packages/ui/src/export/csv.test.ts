import { describe, expect, it } from 'vitest'
import { toCsv } from './csv'

/** The file without its byte order mark. */
const body = (rows: string[][]) => toCsv(rows).slice(1)
const cell = (value: string) => body([[value]]).replace(/\r\n$/, '')

describe('toCsv', () => {
    it('starts with a byte order mark, so spreadsheets read it as UTF-8, and ends rows with CRLF', () => {
        expect(
            toCsv([
                ['name', 'café'],
                ['a', '€5'],
            ])
        ).toBe('\uFEFFname,café\r\na,€5\r\n')
    })

    it.each([
        ['a,b', '"a,b"'],
        ['say "hi"', '"say ""hi"""'],
        ['two\nlines', '"two\nlines"'],
        ['a;b', '"a;b"'],
        [' padded ', '" padded "'],
        ['plain', 'plain'],
        ['', ''],
    ])('quotes %j as %j', (value, written) => {
        expect(cell(value)).toBe(written)
    })

    it.each([
        '=1+1',
        '+SUM(A1)',
        '-cmd|x',
        '@import',
        '  =1',
        '\t=1',
        '\rx',
        '＝1',
        '-1+1',
        '+1 234',
        '--2',
    ])('keeps %j from running as a formula', value => {
        expect(cell(value).replace(/^"/, '')).toMatch(/^'/)
    })

    it.each(['-5', '-1,234.50', '+3.5', '-12%', '-1.2e-3', '-.5'])('leaves %j a number', value => {
        expect(cell(value).replaceAll('"', '')).toBe(value)
    })

    it('guards text after a semicolon or tab too, which some spreadsheets split on', () => {
        expect(cell('a;=1')).toBe('"a;\'=1"')
        expect(cell('a\t@x')).toBe("a\t'@x")
        expect(cell('rose; -5%')).toBe('"rose; -5%"')
    })

    it('drops control characters that have no place in a text file', () => {
        expect(cell('a\u0000b\u0007c')).toBe('abc')
        expect(cell('\u0001=1')).toBe("'=1")
    })
})
