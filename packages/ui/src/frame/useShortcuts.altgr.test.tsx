import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useShortcuts, type Shortcuts } from './useShortcuts'

describe('AltGr', () => {
    it('types its character instead of running a Ctrl+Alt shortcut', () => {
        const on = { togglePanel: vi.fn(), textSize: vi.fn() } as unknown as Shortcuts
        renderHook(() => useShortcuts(on))
        // A Windows keyboard reports AltGr as Ctrl and Alt together.
        const event = new KeyboardEvent('keydown', {
            code: 'KeyB',
            ctrlKey: true,
            altKey: true,
            modifierAltGraph: true,
            cancelable: true,
        })
        window.dispatchEvent(event)
        expect(on.togglePanel).not.toHaveBeenCalled()
        expect(event.defaultPrevented).toBe(false)
    })
})
