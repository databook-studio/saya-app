import { readFileSync } from 'node:fs'
import { screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { engine, mount, sidebar } from '../../test/no-folder-shell'

const about = { info: async () => ({ appVersion: '9.8.7', build: 'release' as const }) }

describe('what a screen reader is told', () => {
    it('calls the message box a text box, the role a text area may have', async () => {
        await mount(engine())
        const box = await screen.findByRole('textbox', { name: 'Message' })
        expect(box).not.toHaveAttribute('role')
        expect(box).not.toHaveAttribute('aria-expanded')
    })

    it('names the button at the sidebar’s foot with the words it shows', async () => {
        await mount(engine(), { about })
        const button = await screen.findByRole('button', { name: /9\.8\.7.*menu/ })
        const shown = button.querySelector('.saya-profile-name')!.textContent!
        expect(button.getAttribute('aria-label')).toContain(shown)
        expect(sidebar()).toContainElement(button)
        // The avatar's letter is drawn by the style, so it is not among the button's words.
        expect(button.textContent).toBe(shown)
    })

    it('wraps what a message’s PDF line says, at the message’s side', () => {
        const css = readFileSync('src/theme/documents.css', 'utf8')
        const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split('}')[0]!
        expect(rule('.saya-user-documents .saya-chip-size')).toContain('white-space: normal;')
        expect(rule('.saya-user-documents .saya-chip')).toContain('flex-wrap: wrap;')
        expect(rule('.saya-documents-lost')).toContain('text-align: right;')
    })

    it('writes the line under a turn in a colour that can be read', () => {
        const css = readFileSync('src/theme/messages.css', 'utf8')
        const rule = /\.saya-turn-footer \{[^}]*\}/.exec(css)![0]
        expect(rule).toContain('color: var(--saya-text-secondary);')
    })
})
