import { Maximize2, PanelRight, Plus, X } from 'lucide-react'
import { IconButton } from '../primitives'
import { KEYS } from '../frame'
import type { PaneId } from '../frame'
import { PANE_META } from './panes'

type Props = {
    pane: PaneId | null
    onClosePane: () => void
    onLauncher: () => void
    onExpand: () => void
    onHide: () => void
}

/** The panel's title row: the open pane's tab chip with a close, "+" for the launcher, expand, hide. */
export function PanelHeader({ pane, onClosePane, onLauncher, onExpand, onHide }: Props) {
    const meta = pane ? PANE_META[pane] : undefined
    return (
        <div className="saya-panel-bar" data-tauri-drag-region>
            {meta && (
                <span className="saya-chip">
                    <meta.Icon size={14} aria-hidden="true" />
                    <span>{meta.title}</span>
                    <IconButton
                        label={`Close ${meta.title}`}
                        icon={X}
                        size={12}
                        onClick={onClosePane}
                    />
                </span>
            )}
            <IconButton label="Open another pane" icon={Plus} onClick={onLauncher} />
            <span className="saya-bar-spacer" data-tauri-drag-region />
            <IconButton label="Expand panel" icon={Maximize2} size={14} onClick={onExpand} />
            <IconButton
                label="Hide panel"
                shortcut={KEYS.panel}
                icon={PanelRight}
                aria-expanded
                onClick={onHide}
            />
        </div>
    )
}
