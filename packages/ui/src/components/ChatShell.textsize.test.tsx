import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { scriptedSetup } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import { SHORTCUT_GROUPS } from './shortcut-groups'

async function mount(saved?: object) {
    let kept: object | undefined = saved
    const view = render(
        <ChatShell
            client={scriptedSetup().client}
            workspace="/work/notes"
            host={{
                openExternal: vi.fn(),
                settings: { load: async () => kept, save: async all => void (kept = all) },
            }}
        />
    )
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
    return { ...view, saved: () => kept as { textSize?: number } | undefined }
}
const press = (code: string, extra: KeyboardEventInit = {}) =>
    fireEvent.keyDown(window, { code, metaKey: true, ...extra })
const rootSize = () => document.documentElement.style.fontSize

afterEach(() => document.documentElement.removeAttribute('style'))

describe('ChatShell: text size', () => {
    it('grows, shrinks and resets from the keyboard, within 80 to 160 percent', async () => {
        const view = await mount()
        expect(rootSize()).toBe('')
        press('Equal')
        expect(rootSize()).toBe('110%')
        press('Equal', { shiftKey: true })
        expect(rootSize()).toBe('120%')
        press('Minus')
        expect(rootSize()).toBe('110%')
        press('Digit0')
        expect(rootSize()).toBe('')
        for (let i = 0; i < 12; i++) press('NumpadAdd')
        expect(rootSize()).toBe('160%')
        for (let i = 0; i < 12; i++) press('NumpadSubtract')
        expect(rootSize()).toBe('80%')
        await waitFor(() => expect(view.saved()?.textSize).toBe(80))
        view.unmount()
        expect(rootSize()).toBe('')
    })

    it('starts at the saved size and is set from Settings > General', async () => {
        await mount({ textSize: 130 })
        await waitFor(() => expect(rootSize()).toBe('130%'))
        press('Comma')
        const select = await screen.findByRole('combobox', { name: 'Text size' })
        expect(select).toHaveValue('130')
        await userEvent.selectOptions(select, '90')
        expect(rootSize()).toBe('90%')
    })

    it('is listed in the keyboard help', () => {
        const labels = SHORTCUT_GROUPS.flatMap(g => g.rows).map(r => `${r.keys} ${r.label}`)
        expect(labels).toEqual(
            expect.arrayContaining(['⌘+ Larger text', '⌘− Smaller text', '⌘0 Default text size'])
        )
    })
})
