import type { PaneId } from '../frame'
import { PANE_META } from './panes'

/** The empty panel: one row per pane the engine's data can fill, with its shortcut. */
export function Launcher({
    panes,
    onOpen,
}: {
    panes: readonly PaneId[]
    onOpen: (pane: PaneId) => void
}) {
    return (
        <ul className="saya-launcher" aria-label="Panes">
            {panes.map(id => {
                const { title, Icon, shortcut } = PANE_META[id]
                return (
                    <li key={id}>
                        <button
                            type="button"
                            className="saya-launch-row"
                            onClick={() => onOpen(id)}
                        >
                            <Icon size={16} aria-hidden="true" />
                            {title}
                            <span className="saya-kbd">{shortcut}</span>
                        </button>
                    </li>
                )
            })}
        </ul>
    )
}
