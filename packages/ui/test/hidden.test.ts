import { readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const sheets = readdirSync('src/theme').filter(name => name.endsWith('.css'))
const css = sheets
    .map(name => readFileSync(`src/theme/${name}`, 'utf8'))
    .join('\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')

/**
 * A class that sets `display` beats the `hidden` attribute, so what the page hides stays on
 * screen. One rule has to win over every such class, and nothing may win over it.
 */
describe('the hidden attribute', () => {
    it('hides, whatever a class says about display', () => {
        expect(css).toMatch(/\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/)
    })

    it('is never overruled by a display marked important', () => {
        const forced = [...css.matchAll(/display:\s*([a-z-]+)\s*!important/g)].map(m => m[1])
        expect(forced.filter(value => value !== 'none')).toEqual([])
    })
})
