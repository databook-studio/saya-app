import { COMPOSER_SHORTCUTS, HELP_KEYS } from '../composer'
import { KEYS } from '../frame'

/** The window's keys. Read by the help dialog and the settings page, from one table. */
export const WINDOW_SHORTCUTS = {
    title: 'Window',
    rows: [
        { keys: KEYS.sidebar, label: 'Show or hide the sidebar' },
        { keys: KEYS.panel, label: 'Show or hide the side panel' },
        { keys: KEYS.search, label: 'Search chats' },
        { keys: KEYS.newChat, label: 'New chat' },
        { keys: KEYS.find, label: 'Find in this chat' },
        { keys: KEYS.changes, label: 'Open changes' },
        { keys: KEYS.tasks, label: 'Open tasks' },
        { keys: KEYS.activity, label: 'Open activity' },
        { keys: KEYS.jobs, label: 'Open jobs' },
        { keys: KEYS.files, label: 'Open files' },
        { keys: KEYS.terminal, label: 'Open the terminal' },
        { keys: KEYS.preview, label: 'Open the preview' },
        { keys: KEYS.split, label: 'Split the chat, or close the split' },
        { keys: KEYS.textBigger, label: 'Larger text' },
        { keys: KEYS.textSmaller, label: 'Smaller text' },
        { keys: KEYS.textReset, label: 'Default text size' },
        { keys: KEYS.settings, label: 'Settings' },
        { keys: HELP_KEYS, label: 'This list' },
    ],
}

export const SHORTCUT_GROUPS = [COMPOSER_SHORTCUTS, WINDOW_SHORTCUTS]
