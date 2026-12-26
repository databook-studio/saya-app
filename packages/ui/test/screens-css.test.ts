// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const read = (path: string) =>
    readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8').replace(
        /\/\*[\s\S]*?\*\//g,
        ''
    )

/** The declarations of every rule whose selector list names exactly this selector. */
function declarations(css: string, selector: string): string {
    return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
        .filter(([, list]) => list!.split(',').some(s => s.trim() === selector))
        .map(([, , body]) => body!.replace(/\s+/g, ' ').trim())
        .join(' ')
}

describe('a tick box or a choice and its words', () => {
    it.each([
        ['settings-controls.css', '.saya-setup-check'],
        ['overlays.css', '.saya-dialog-choice'],
        ['overlays.css', '.saya-rewind-scope'],
        ['mcp.css', '.saya-mcp-kind label'],
        ['reminders.css', '.saya-reminder-kinds label'],
    ])('in %s, %s keeps them side by side', (file, selector) => {
        const rule = declarations(read(`../src/theme/${file}`), selector)
        expect(rule).toMatch(/display: (inline-)?flex;/)
        expect(rule).not.toContain('space-between')
    })
})

/**
 * A screen or dialog that fills the window must stay reachable when it is taller than the
 * window. jsdom does no layout, so these hold the rules the browser check relies on.
 */
describe('screens taller than the window', () => {
    const setup = read('../src/theme/setup.css')
    const screen = declarations(setup, '.saya-setup-screen')

    it('lets the setup screen grow and the page scroll, undoing the frame it borrows', () => {
        expect(screen).toMatch(/(?<![-\w])height: auto;/)
        expect(screen).toMatch(/overflow: visible;/)
        // Without this the padding is added to the full height, so it always overflows.
        expect(screen).toMatch(/box-sizing: border-box;/)
    })

    it('centres the setup screen only while it fits, so the top is never cut off', () => {
        expect(screen).not.toMatch(/align-items: center|justify-content: center/)
        expect(declarations(setup, '.saya-setup-screen > *')).toMatch(/margin: auto;/)
    })

    it('centres the start screen only while it fits, and scrolls when it does not', () => {
        const frame = read('../src/theme/frame.css')
        expect(declarations(frame, '.saya-start')).not.toMatch(/justify-content: center/)
        expect(declarations(frame, '.saya-start > :first-child')).toMatch(/margin-top: auto;/)
        expect(declarations(frame, '.saya-start')).toMatch(/overflow-y: auto;/)
    })

    it('scrolls the settings section list in a short window', () => {
        const frame = read('../src/theme/settings-frame.css')
        expect(declarations(frame, '.saya-settings-tabs')).toMatch(/overflow-y: auto;/)
    })

    it('never squashes the thing a confirm dialog asks about; the dialog scrolls instead', () => {
        const overlays = read('../src/theme/overlays.css')
        const detail = declarations(overlays, '.saya-dialog > .saya-approval-command')
        expect(detail).toMatch(/flex-shrink: 0;/)
        expect(detail).toMatch(/max-height: min\(16rem, 30vh\);/)
    })

    it('lines a ghost button up with the text above it in setup', () => {
        const setup = read('../src/theme/setup.css')
        const ghost = ".saya-setup .saya-actions > .saya-btn[data-variant='ghost']:first-child"
        expect(declarations(setup, ghost)).toMatch(
            /margin-left: calc\(-1 \* var\(--saya-space-md\)\);/
        )
    })
})

describe('a banner’s button', () => {
    it('keeps its word on one line however long the message is', () => {
        const rules = declarations(read('../src/theme/frame.css'), '.saya-banner .saya-btn')
        expect(rules).toContain('flex-shrink: 0')
        expect(rules).toContain('white-space: nowrap')
    })
})

describe('the card of changed files', () => {
    it('is as wide as the answer above it', () => {
        const rule = declarations(read('../src/theme/tools.css'), '.saya-turn-changes')
        expect(rule).toMatch(/max-width: var\(--saya-column\);/)
        expect(rule).toMatch(/margin: \S+ auto;/)
    })
})
