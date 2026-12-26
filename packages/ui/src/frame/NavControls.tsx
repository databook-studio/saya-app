import { ArrowLeft, ArrowRight, PanelLeft } from 'lucide-react'
import { IconButton } from '../primitives'
import { KEYS } from './useShortcuts'
import type { SessionHistory } from './useSessionHistory'

type Props = {
    sidebarOpen: boolean
    onToggleSidebar: () => void
    history: SessionHistory
}

/** Sidebar toggle with back and forward through visited chats. */
export function NavControls({ sidebarOpen, onToggleSidebar, history }: Props) {
    const to = (title: string | undefined, none: string) =>
        title === undefined ? none : `To “${title}”`
    return (
        <>
            <IconButton
                label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
                shortcut={KEYS.sidebar}
                icon={PanelLeft}
                aria-expanded={sidebarOpen}
                onClick={onToggleSidebar}
            />
            <IconButton
                label="Back"
                className="saya-nav-arrow"
                hint={to(history.backTitle, 'No earlier chat')}
                icon={ArrowLeft}
                disabled={!history.canBack}
                onClick={history.back}
            />
            <IconButton
                label="Forward"
                className="saya-nav-arrow"
                hint={to(history.forwardTitle, 'No later chat')}
                icon={ArrowRight}
                disabled={!history.canForward}
                onClick={history.forward}
            />
        </>
    )
}
