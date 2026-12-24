import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { inputsLine, isCopyleft, render } from './notices-lib.mjs'

const root = new URL('..', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')

const entry = (name, license, ...texts) => ({ name, version: '1.0.0', license, texts, authors: [] })

describe('copyleft', () => {
    it.each(['MPL-2.0', 'GPL-3.0-only', 'LGPL-2.1 OR EPL-2.0', 'MIT AND MPL-2.0'])(
        '%s is flagged',
        license => expect(isCopyleft(license)).toBe(true)
    )
    it.each(['MIT', 'MIT OR MPL-2.0', '(MIT OR Apache-2.0) AND Unicode-3.0', 'Zlib'])(
        '%s is not',
        license => expect(isCopyleft(license)).toBe(false)
    )
})

describe('the notices', () => {
    const text = render({
        inputs: 'Inputs: x',
        groups: [
            { title: 'App', entries: [entry('a', 'MIT', 'MIT words'), entry('c', 'MPL-2.0')] },
            { title: 'Engine', entries: [entry('b', 'MIT', 'MIT words\n')] },
        ],
    })

    it('list every package with its licence and say which are copyleft', () => {
        expect(text).toContain('a 1.0.0: MIT')
        expect(text).toContain('b 1.0.0: MIT')
        expect(text).toMatch(/Copyleft licences\n[^]*c 1\.0\.0: MPL-2\.0/)
    })

    it('give each licence text once, with everything it covers', () => {
        expect(text.match(/MIT words/g)).toHaveLength(1)
        expect(text).toContain('Applies to: a 1.0.0, b 1.0.0')
    })

    it('take texts that differ only in wrapping for one', () => {
        const entries = [
            entry('a', 'MIT', 'one two\nthree'),
            entry('b', 'MIT', '  one\r\ntwo   three'),
        ]
        const wrapped = render({ inputs: '', groups: [{ title: 'App', entries }] })
        expect(wrapped.match(/Applies to:/g)).toHaveLength(1)
    })

    it('say where the source of a copyleft part can be had', () => {
        const mpl = { ...entry('c', 'MPL-2.0'), source: 'https://example.invalid/c/1.0.0' }
        const listed = render({ inputs: '', groups: [{ title: 'App', entries: [mpl] }] })
        expect(listed).toContain('source: https://example.invalid/c/1.0.0')
    })

    it('say so when a package ships no licence file', () => {
        expect(text).toMatch(/c 1\.0\.0: MPL-2\.0 \(no licence file in the package\)/)
    })
})

describe('the committed list', () => {
    const committed = read('apps/desktop/THIRD-PARTY-NOTICES.txt')

    it('was made from what is locked now', () => {
        // Stale? Run: node scripts/notices.mjs --engine <saya-cli checkout at engine.lock>
        expect(committed).toContain(inputsLine(read))
    })

    it('names every package the page ships and the engine', () => {
        const { packages } = JSON.parse(read('package-lock.json'))
        const shipped = Object.entries(packages).filter(
            ([path, p]) => path.includes('node_modules/') && !p.dev && !p.link
        )
        expect(shipped.length).toBeGreaterThan(100)
        for (const [path, p] of shipped) {
            const name = path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length)
            expect(committed).toContain(`${name} ${p.version}: `)
        }
        expect(committed).toMatch(/^saya-cli \d+\.\d+\.\d+: Apache-2\.0$/m)
    })
})

describe('the maths fonts', () => {
    it('are listed under their own licence, which the package file does not mention', () => {
        const committed = read('apps/desktop/THIRD-PARTY-NOTICES.txt')
        expect(committed).toMatch(/^KaTeX fonts [\d.]+: OFL-1\.1$/m)
        expect(committed).toContain('SIL OPEN FONT LICENSE Version 1.1')
    })
})
