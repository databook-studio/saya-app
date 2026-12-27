import { Columns2, Ellipsis, ListTree, PanelRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton, Menu } from '../primitives'
import { NavControls } from './NavControls'
import { KEYS } from './useShortcuts'
import type { SessionHistory } from './useSessionHistory'

type Props = {
    title: string
    sessionId: string | undefined
    sidebarOpen: boolean
    panelOpen: boolean
    history: SessionHistory
    /** The environment and context popover, wrapping the header's trigger button. */
    context: (trigger: ReactNode) => ReactNode
    /** The chat's pull request chip, when it has one. */
    prChip?: ReactNode
    onToggleSidebar: () => void
    onTogglePanel: () => void
    /** Present when the shell can split the chat; `split` says whether it is split now. */
    onToggleSplit?: () => void
    split?: boolean
    /** Present for a chat without a folder of its own choosing. */
    onSaveFiles?: (() => void) | undefined
}

/**
 * The conversation's title row: the title, a menu for the session, and the context button.
 * It carries the sidebar controls while the sidebar is closed and the panel toggle while
 * the panel is closed. It is the window's drag region.
 */
export function Header({
    title,
    sessionId,
    sidebarOpen,
    panelOpen,
    history,
    context,
    prChip,
    onToggleSidebar,
    onTogglePanel,
    onToggleSplit,
    split = false,
    onSaveFiles,
}: Props) {
    return (
        <header className="saya-bar" data-tauri-drag-region>
            {!sidebarOpen && (
                <NavControls
                    sidebarOpen={sidebarOpen}
                    onToggleSidebar={onToggleSidebar}
                    history={history}
                />
            )}
            <h1 className="saya-title" title={title}>
                {title}
            </h1>
            {sessionId && (
                <Menu
                    trigger={<IconButton label="Chat actions" icon={Ellipsis} />}
                    items={[
                        ...(onSaveFiles
                            ? [{ label: 'Save files to a folder…', onSelect: onSaveFiles }]
                            : []),
                        {
                            label: 'Copy chat id',
                            onSelect: () => void navigator.clipboard?.writeText(sessionId),
                        },
                    ]}
                />
            )}
            <span className="saya-bar-spacer" data-tauri-drag-region />
            {prChip}
            {onToggleSplit && (
                <IconButton
                    label="Split view"
                    shortcut={KEYS.split}
                    icon={Columns2}
                    aria-pressed={split}
                    onClick={onToggleSplit}
                />
            )}
            {context(<IconButton label="Environment and context" icon={ListTree} />)}
            {!panelOpen && (
                <IconButton
                    label="Show panel"
                    shortcut={KEYS.panel}
                    icon={PanelRight}
                    aria-expanded={false}
                    onClick={onTogglePanel}
                />
            )}
        </header>
    )
}
