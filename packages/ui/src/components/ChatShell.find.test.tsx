import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { scriptedSetup } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import { SHORTCUT_GROUPS } from './shortcut-groups'

async function mount() {
    render(
        <ChatShell
            client={scriptedSetup().client}
            workspace="/work/notes"
            host={{ openExternal: vi.fn() }}
        />
    )
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
}
const press = (code: string) => fireEvent.keyDown(window, { code, metaKey: true })
const bars = () => screen.queryAllByRole('search')

describe('ChatShell: find in chat', () => {
    it('opens on Cmd+F and gives the focus back to the message box on Escape', async () => {
        await mount()
        const box = screen.getByRole('combobox', { name: 'Message' })
        box.focus()
        press('KeyF')
        expect(screen.getByRole('searchbox', { name: 'Find in chat' })).toHaveFocus()
        await userEvent.keyboard('{Escape}')
        expect(bars()).toHaveLength(0)
        expect(box).toHaveFocus()
    })

    it('searches the split pane you are working in, one bar at a time', async () => {
        await mount()
        press('Backslash')
        const pane = await screen.findByRole('region', { name: 'Second chat' })
        const picker = within(pane).getByRole('combobox', { name: 'Second chat' })
        await userEvent.selectOptions(
            picker,
            within(picker).getByRole('option', { name: 'Summarise the meeting notes' })
        )
        const second = await within(pane).findByRole('combobox', { name: 'Message' })
        await waitFor(() => expect(second).toBeEnabled())
        await userEvent.click(second)
        press('KeyF')
        expect(bars()).toHaveLength(1)
        expect(within(pane).getByRole('searchbox', { name: 'Find in chat' })).toHaveFocus()
        const first = screen.getByRole('region', { name: 'Chat in view' })
        await userEvent.click(within(first).getByRole('combobox', { name: 'Message' }))
        press('KeyF')
        expect(bars()).toHaveLength(1)
        expect(within(first).getByRole('searchbox', { name: 'Find in chat' })).toHaveFocus()
    })

    it('is listed in the keyboard help', () => {
        const rows = SHORTCUT_GROUPS.flatMap(g => g.rows)
        expect(rows).toContainEqual({ keys: '⌘F', label: 'Find in this chat' })
    })
})
