import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { COMPOSER_SHORTCUTS } from './shortcuts'
import { ShortcutsDialog, useShortcutsHelp } from './ShortcutsDialog'

const GROUPS = [COMPOSER_SHORTCUTS, { title: 'Window', rows: [{ keys: '⌘B', label: 'Sidebar' }] }]

function Host() {
    const { open, setOpen } = useShortcutsHelp()
    return <ShortcutsDialog open={open} onOpenChange={setOpen} groups={GROUPS} />
}

const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init)

describe('ShortcutsDialog', () => {
    it('opens on Cmd+/ and lists every group passed in, from the same tables', () => {
        render(<Host />)
        expect(screen.queryByRole('dialog')).toBeNull()
        press({ code: 'Slash', metaKey: true })
        const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' })
        expect(dialog).toBeInTheDocument()
        for (const row of COMPOSER_SHORTCUTS.rows) {
            expect(screen.getByText(row.label)).toBeInTheDocument()
        }
        expect(screen.getByRole('region', { name: 'Window' })).toHaveTextContent('⌘B')
    })

    it('opens on Ctrl+/ too, closes on the same keys and on Escape', async () => {
        render(<Host />)
        press({ code: 'Slash', ctrlKey: true })
        expect(screen.getByRole('dialog')).toBeInTheDocument()
        press({ code: 'Slash', ctrlKey: true })
        expect(screen.queryByRole('dialog')).toBeNull()
        press({ code: 'Slash', ctrlKey: true })
        await userEvent.keyboard('{Escape}')
        expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('ignores a bare slash and other modifiers', () => {
        render(<Host />)
        press({ code: 'Slash' })
        press({ code: 'Slash', metaKey: true, shiftKey: true })
        press({ code: 'KeyK', metaKey: true })
        expect(screen.queryByRole('dialog')).toBeNull()
    })
})
