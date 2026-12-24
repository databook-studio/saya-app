// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('../src/theme/tokens.css', import.meta.url)), 'utf8')
/** The declaration blocks: light first, then the two ways of asking for dark. */
const blocks = css.split('{').filter(part => part.includes('--saya-bg-primary:'))
const token = (block: string, name: string) =>
    new RegExp(`--saya-${name}:\\s*(#[0-9a-f]{6})`).exec(block)?.[1]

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

describe('code colours', () => {
    it('has one light and two dark definitions', () => {
        expect(blocks).toHaveLength(3)
    })

    it.each(['keyword', 'string', 'number', 'comment', 'title', 'type'])(
        '%s meets AA on every code background, in both themes',
        name => {
            for (const block of blocks) {
                const colour = token(block, `code-${name}`)
                expect(colour).toBeDefined()
                for (const background of ['bg-primary', 'bg-secondary'])
                    expect(ratio(colour!, token(block, background)!)).toBeGreaterThanOrEqual(4.5)
            }
        }
    )
})
