// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const theme = fileURLToPath(new URL('../src/theme/', import.meta.url))
const sheets = readdirSync(theme).filter(name => name.endsWith('.css'))

/**
 * Text size is the root font size, so every length that holds text must be in rem. Only
 * hairlines (1 px borders, 2 px focus rings), the pill radius and media queries stay in px.
 */
describe('theme units', () => {
    it.each(sheets)('%s sizes things in rem', name => {
        const css = readFileSync(theme + name, 'utf8')
            .replace(/\/\*[\s\S]*?\*\//g, '')
            .replace(/@media[^{]*/g, '')
            // The two widths the layout owns are scaled where they are used.
            .replace(/var\(--saya-(sidebar|panel)-w, \d+px\)/g, '')
        const fixed = [...css.matchAll(/(?<![\w.-])-?(\d+(?:\.\d+)?)px/g)]
            .map(m => Number(m[1]))
            .filter(px => px > 2 && px !== 999)
        expect(fixed).toEqual([])
    })
})
