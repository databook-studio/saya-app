import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const css = readFileSync(resolve(__dirname, '../src/theme/messages.css'), 'utf8')

describe('the turn footer', () => {
    it('stays in the centred column with the text above it', () => {
        const rule = /\.saya-turn-footer\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
        // A `margin` shorthand here would replace the row's `0 auto` centring.
        expect(rule).not.toMatch(/(^|;|\s)margin\s*:\s*0\s*;/)
    })

    it('keeps the usual space below it, away from the next message', () => {
        const rule = /\.saya-turn-footer\s*\{([^}]*)\}/.exec(css)?.[1] ?? ''
        expect(rule).toContain('margin-bottom: var(--saya-space-lg)')
    })
})
