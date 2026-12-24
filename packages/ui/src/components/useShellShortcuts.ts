import { useMemo, type Dispatch } from 'react'
import { useShortcuts, type LayoutAction, type PaneId } from '../frame'
import type { ChatHost } from './types'

type Args = {
    dispatch: Dispatch<LayoutAction>
    host: ChatHost
    /** The engine offers jobs and a chat is open. */
    jobs: boolean
    onSearch: () => void
    onNewChat: () => void
    onSettings: () => void
    onSplit: () => void
    onFind: () => void
    onTextSize: (by: 1 | -1 | 0) => void
}

/** The window's keys, bound to the layout and to the dialogs the shell owns. */
export function useShellShortcuts({
    dispatch,
    host,
    jobs,
    onSearch,
    onNewChat,
    onSettings,
    onSplit,
    onFind,
    onTextSize,
}: Args): void {
    const shortcuts = useMemo(() => {
        const open = (pane: PaneId) => () => dispatch({ type: 'open_pane', pane })
        return {
            toggleSidebar: () => dispatch({ type: 'toggle_sidebar' }),
            togglePanel: () => dispatch({ type: 'toggle_panel' }),
            changes: open('changes'),
            tasks: open('tasks'),
            activity: open('activity'),
            jobs: jobs ? open('jobs') : undefined,
            files: host.files ? open('files') : undefined,
            terminal: host.terminal ? open('terminal') : undefined,
            preview: host.preview ? open('preview') : undefined,
            search: () => {
                dispatch({ type: 'show_sidebar' })
                onSearch()
            },
            newChat: () => {
                dispatch({ type: 'show_sidebar' })
                onNewChat()
            },
            settings: onSettings,
            split: onSplit,
            find: onFind,
            textSize: onTextSize,
        }
    }, [
        dispatch,
        jobs,
        host.files,
        host.terminal,
        host.preview,
        onSearch,
        onNewChat,
        onSettings,
        onSplit,
        onFind,
        onTextSize,
    ])
    useShortcuts(shortcuts)
}
