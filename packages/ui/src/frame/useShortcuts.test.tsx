import { fireEvent, render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useShortcuts, type Shortcuts } from './useShortcuts'

const handlers = (): Shortcuts => ({
    toggleSidebar: vi.fn(),
    togglePanel: vi.fn(),
    changes: vi.fn(),
    tasks: vi.fn(),
    activity: vi.fn(),
    search: vi.fn(),
    newChat: vi.fn(),
    find: vi.fn(),
    textSize: vi.fn(),
})

function Harness({ on }: { on: Shortcuts }) {
    useShortcuts(on)
    return null
}

const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init)

describe('useShortcuts', () => {
    it('maps the documented chords to their actions, on the physical key', () => {
        const on = handlers()
        render(<Harness on={on} />)
        press({ code: 'KeyB', metaKey: true })
        press({ code: 'KeyB', metaKey: true, altKey: true })
        press({ code: 'KeyD', metaKey: true, shiftKey: true })
        press({ code: 'KeyT', ctrlKey: true, shiftKey: true })
        press({ code: 'KeyA', metaKey: true, shiftKey: true })
        press({ code: 'KeyK', metaKey: true })
        press({ code: 'KeyN', metaKey: true })
        expect(on.toggleSidebar).toHaveBeenCalledTimes(1)
        expect(on.togglePanel).toHaveBeenCalledTimes(1)
        expect(on.changes).toHaveBeenCalledTimes(1)
        expect(on.tasks).toHaveBeenCalledTimes(1)
        expect(on.activity).toHaveBeenCalledTimes(1)
        expect(on.search).toHaveBeenCalledTimes(1)
        expect(on.newChat).toHaveBeenCalledTimes(1)
    })

    it('maps preview, settings and split, and does nothing for a pane the host lacks', () => {
        const on = { ...handlers(), preview: vi.fn(), settings: vi.fn(), split: vi.fn() }
        render(<Harness on={on} />)
        press({ code: 'KeyP', metaKey: true, shiftKey: true })
        press({ code: 'Comma', metaKey: true })
        press({ code: 'Backslash', ctrlKey: true })
        expect(
            [on.preview, on.settings, on.split].map(f => vi.mocked(f).mock.calls.length)
        ).toEqual([1, 1, 1])
        const bare = handlers()
        const view = render(<Harness on={bare} />)
        press({ code: 'KeyP', metaKey: true, shiftKey: true })
        press({ code: 'Comma', metaKey: true, shiftKey: true })
        view.unmount()
        for (const fn of Object.values(bare)) expect(fn).not.toHaveBeenCalled()
    })

    it('ignores keys without Cmd or Ctrl, other chords and other letters', () => {
        const on = handlers()
        render(<Harness on={on} />)
        press({ code: 'KeyB' })
        press({ code: 'KeyX', metaKey: true })
        press({ code: 'KeyX', metaKey: true, shiftKey: true })
        press({ code: 'KeyX', metaKey: true, altKey: true })
        press({ code: 'KeyB', metaKey: true, altKey: true, shiftKey: true })
        for (const fn of Object.values(on)) expect(fn).not.toHaveBeenCalled()
    })

    it('stops listening when unmounted', () => {
        const on = handlers()
        const { unmount } = render(<Harness on={on} />)
        unmount()
        press({ code: 'KeyB', metaKey: true })
        expect(on.toggleSidebar).not.toHaveBeenCalled()
    })

    it('maps Shift+Cmd+F to Files and Ctrl+` to Terminal only when they are offered', () => {
        const on = { ...handlers(), files: vi.fn(), terminal: vi.fn() }
        render(<Harness on={on} />)
        press({ code: 'KeyF', metaKey: true, shiftKey: true })
        press({ code: 'Backquote', ctrlKey: true })
        press({ code: 'Backquote', ctrlKey: true, shiftKey: true })
        press({ code: 'Backquote', metaKey: true })
        expect(on.files).toHaveBeenCalledTimes(1)
        expect(on.terminal).toHaveBeenCalledTimes(1)
        const bare = handlers()
        const second = render(<Harness on={bare} />)
        press({ code: 'KeyF', metaKey: true, shiftKey: true })
        press({ code: 'Backquote', ctrlKey: true })
        expect(bare.search).not.toHaveBeenCalled()
        second.unmount()
    })
})
