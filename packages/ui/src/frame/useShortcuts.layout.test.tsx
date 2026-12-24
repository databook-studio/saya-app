import { fireEvent, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useShortcuts, type Shortcuts } from './useShortcuts'

function mount() {
    const on = {
        toggleSidebar: vi.fn(),
        togglePanel: vi.fn(),
        changes: vi.fn(),
        tasks: vi.fn(),
        activity: vi.fn(),
        search: vi.fn(),
        newChat: vi.fn(),
        find: vi.fn(),
        settings: vi.fn(),
        textSize: vi.fn(),
    } satisfies Shortcuts
    renderHook(() => useShortcuts(on))
    return on
}

const press = (key: string, code: string) => fireEvent.keyDown(window, { key, code, ctrlKey: true })

describe('shortcuts by the character of a key', () => {
    it.each([
        ['sent without a physical key, by software', ''],
        ['on a layout with the comma elsewhere (AZERTY)', 'KeyM'],
    ])('opens Settings with Ctrl+comma %s', (_, code) => {
        const on = mount()
        press(',', code)
        expect(on.settings).toHaveBeenCalledTimes(1)
    })

    it('still opens Settings from the comma key’s place', () => {
        const on = mount()
        press(';', 'Comma')
        expect(on.settings).toHaveBeenCalledTimes(1)
    })

    it('reads a letter from the character when there is no physical key', () => {
        const on = mount()
        press('n', '')
        press('k', '')
        expect(on.newChat).toHaveBeenCalledTimes(1)
        expect(on.search).toHaveBeenCalledTimes(1)
    })

    it('does not take a letter’s character over its physical key', () => {
        const on = mount()
        press('n', 'KeyL')
        expect(on.newChat).not.toHaveBeenCalled()
    })
})
