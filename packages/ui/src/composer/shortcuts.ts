import { keyLabel } from '../utils/platform'
export interface ShortcutRow {
    keys: string
    label: string
}

export interface ShortcutGroup {
    title: string
    rows: readonly ShortcutRow[]
}

/** The composer's keys, in one table the help dialog reads. */
export const COMPOSER_SHORTCUTS: ShortcutGroup = {
    title: 'Writing',
    rows: [
        { keys: 'Enter', label: 'Send, or queue while a reply is running' },
        { keys: keyLabel('⇧Enter'), label: 'New line' },
        { keys: 'Esc', label: 'Stop the reply, or close a suggestion list' },
        { keys: '↑ ↓', label: 'Earlier prompts in an empty message' },
        { keys: '@', label: 'Mention a file' },
        { keys: '/', label: 'Commands' },
        { keys: 'Tab', label: 'Accept the highlighted suggestion' },
    ],
}

export const HELP_KEYS = keyLabel('⌘/')

/** Cmd or Ctrl with the slash key, matched on the physical key. */
export const isHelpShortcut = (event: KeyboardEvent): boolean =>
    (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.code === 'Slash'
