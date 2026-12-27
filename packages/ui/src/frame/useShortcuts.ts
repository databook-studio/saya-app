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

/**
 * The key's place on the keyboard. Software that types (a remote desktop, an on-screen keyboard,
 * automation) can send none; the character then says which key was meant.
 */
function place(event: KeyboardEvent): string {
    if (event.code) return event.code
    if (/^[a-z]$/i.test(event.key)) return `Key${event.key.toUpperCase()}`
    if (event.key === '\\') return 'Backslash'
    return event.key === '`' ? 'Backquote' : ''
}

function pick(event: KeyboardEvent, on: Shortcuts): (() => void) | undefined {
    const code = place(event)
    const size = TEXT_KEYS[code]
    if (size !== undefined && !event.altKey && (size === 1 || !event.shiftKey))
        return () => on.textSize(size)
    if (event.altKey && !event.shiftKey) return code === 'KeyB' ? on.togglePanel : undefined
    if (event.shiftKey && !event.altKey) {
        if (code === 'KeyD') return on.changes
        if (code === 'KeyT') return on.tasks
        if (code === 'KeyA') return on.activity
        if (code === 'KeyJ') return on.jobs
        if (code === 'KeyF') return on.files
        if (code === 'KeyP') return on.preview
        return undefined
    }
    if (
        event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        code === 'Backquote'
    ) {
        return on.terminal
    }
    if (event.altKey || event.shiftKey) return undefined
    if (code === 'KeyB') return on.toggleSidebar
    if (code === 'KeyK') return on.search
    if (code === 'KeyN') return on.newChat
    if (code === 'KeyF') return on.find
    // The comma is elsewhere on some layouts (AZERTY), and the label promises the character.
    if (code === 'Comma' || event.key === ',') return on.settings
    if (code === 'Backslash') return on.split
    return undefined
}
