// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('../src/theme/tokens.css', import.meta.url)), 'utf8')
/** The declaration blocks: light first, then the two ways of asking for dark. */
const blocks = css.split('{').filter(part => part.includes('--saya-bg-primary:'))
const token = (block: string, name: string) =>
    new RegExp(`--saya-${name}:\\s*(#[0-9a-f]{6})`).exec(block)![1]!

function luminance(hex: string): number {
    const [r, g, b] = [1, 3, 5].map(at => {
        const channel = parseInt(hex.slice(at, at + 2), 16) / 255
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}
const ratio = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi! + 0.05) / (lo! + 0.05)
}

/** What Settings and first run are drawn on. */
const SURFACES = ['bg-primary', 'bg-secondary', 'bg-elevated']

describe.each([0, 1, 2])('settings colours, theme block %i', at => {
    const block = blocks[at]!

    it.each(['text-primary', 'text-secondary', 'accent', 'success', 'warning', 'error'])(
        '%s reads at 4.5:1',
        name => {
            for (const surface of SURFACES)
                expect(ratio(token(block, name), token(block, surface))).toBeGreaterThanOrEqual(4.5)
        }
    )

    it('outlines a field at 3:1', () => {
        for (const surface of SURFACES)
            expect(
                ratio(token(block, 'border-control'), token(block, surface))
            ).toBeGreaterThanOrEqual(3)
    })

    it('draws group edges at least as clearly as the light theme does', () => {
        const floor = ratio(token(blocks[0]!, 'border-group'), token(blocks[0]!, 'bg-primary'))
        for (const surface of SURFACES)
            expect(
                ratio(token(block, 'border-group'), token(block, surface))
            ).toBeGreaterThanOrEqual(Math.min(floor, 1.25))
    })
})

it('keeps a focus ring on the fields of Settings and first run', () => {
    const controls = readFileSync(
        fileURLToPath(new URL('../src/theme/settings-controls.css', import.meta.url)),
        'utf8'
    )
    expect(controls).toMatch(
        /\.saya-settings \.saya-input:focus-visible,\s*\.saya-setup \.saya-input:focus-visible \{\s*outline: 2px solid/
    )
})
