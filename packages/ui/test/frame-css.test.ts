// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(
    fileURLToPath(new URL('../src/theme/frame.css', import.meta.url)),
    'utf8'
).replace(/\/\*[\s\S]*?\*\//g, '')

/** The declarations of every rule whose selector list names exactly this selector. */
function declarations(selector: string): string {
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(([, list]) => list!.split(',').some(s => s.trim() === selector))
        .map(([, , body]) => body)
        .join(';')
}

/**
 * A closed pane is `display: none`, so it leaves the grid. Unless each pane names its own
 * column, auto-placement moves the chat into the closed pane's zero-width track.
 */
describe('frame grid placement', () => {
    it.each([
        ['.saya-sidebar', '1'],
        ['.saya-main', '2'],
        ['.saya-panel', '3'],
    ])('keeps %s in column %s whatever is hidden', (selector, column) => {
        expect(declarations(selector)).toMatch(new RegExp(`grid-column:\\s*${column}\\s*(;|$)`))
        expect(declarations(selector)).toMatch(/grid-row:\s*1\s*(;|$)/)
    })
})
