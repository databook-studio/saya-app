import { keyLabel } from '../utils/platform'
import { useEffect } from 'react'

export interface Shortcuts {
    toggleSidebar: () => void
    togglePanel: () => void
    changes: () => void
    tasks: () => void
    activity: () => void
    /** Offered only when the engine has jobs and a chat is open. */
    jobs?: () => void
    search: () => void
    newChat: () => void
    find: () => void
    /** Offered only when the host can supply the pane. */
    files?: () => void
    terminal?: () => void
    preview?: () => void
    settings?: () => void
    split?: () => void
    /** One step larger or smaller, or 0 for the default size. */
    textSize: (by: 1 | -1 | 0) => void
}

/** Stated in Mac symbols; `KEYS` writes them this system's way. */
const MAC_KEYS = {
    sidebar: '⌘B',
    panel: '⌥⌘B',
    changes: '⇧⌘D',
    tasks: '⇧⌘T',
    activity: '⇧⌘A',
    jobs: '⇧⌘J',
    search: '⌘K',
    newChat: '⌘N',
    find: '⌘F',
    files: '⇧⌘F',
    terminal: '⌃`',
    preview: '⇧⌘P',
    settings: '⌘,',
    split: '⌘\\',
    textBigger: '⌘+',
    textSmaller: '⌘−',
    textReset: '⌘0',
} as const

/** Shown in tooltips and menus. Cmd on macOS, Ctrl elsewhere. */
export const KEYS = Object.fromEntries(
    Object.entries(MAC_KEYS).map(([name, keys]) => [name, keyLabel(keys)])
) as Record<keyof typeof MAC_KEYS, string>

/** Window-level shortcuts, matched on the physical key so Option does not change the letter. */
export function useShortcuts(on: Shortcuts): void {
    useEffect(() => {
        const handler = (event: KeyboardEvent) => {
            if (!(event.metaKey || event.ctrlKey) || event.defaultPrevented) return
            // AltGr arrives as Ctrl and Alt: it is typing a character.
            if (event.getModifierState('AltGraph')) return
            const run = pick(event, on)
            if (!run) return
            event.preventDefault()
            run()
        }
        window.addEventListener('keydown', handler)
        return () => window.removeEventListener('keydown', handler)
    }, [on])
}

/** Plus and minus are on the same keys with or without Shift, and on the number pad. */
const TEXT_KEYS: Partial<Record<string, 1 | -1 | 0>> = {
    Equal: 1,
    NumpadAdd: 1,
    Minus: -1,
    NumpadSubtract: -1,
    Digit0: 0,
    Numpad0: 0,
}

function pick(event: KeyboardEvent, on: Shortcuts): (() => void) | undefined {
    const size = TEXT_KEYS[event.code]
    if (size !== undefined && !event.altKey && (size === 1 || !event.shiftKey))
        return () => on.textSize(size)
    if (event.altKey && !event.shiftKey) return event.code === 'KeyB' ? on.togglePanel : undefined
    if (event.shiftKey && !event.altKey) {
        if (event.code === 'KeyD') return on.changes
        if (event.code === 'KeyT') return on.tasks
        if (event.code === 'KeyA') return on.activity
        if (event.code === 'KeyJ') return on.jobs
        if (event.code === 'KeyF') return on.files
        if (event.code === 'KeyP') return on.preview
        return undefined
    }
    if (
        event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === 'Backquote'
    ) {
        return on.terminal
    }
    if (event.altKey || event.shiftKey) return undefined
    if (event.code === 'KeyB') return on.toggleSidebar
    if (event.code === 'KeyK') return on.search
    if (event.code === 'KeyN') return on.newChat
    if (event.code === 'KeyF') return on.find
    if (event.code === 'Comma') return on.settings
    if (event.code === 'Backslash') return on.split
    return undefined
}
