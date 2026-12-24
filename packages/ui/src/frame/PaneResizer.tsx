import type { Dispatch } from 'react'
import type { LayoutAction, LayoutState } from './layout-state'
import { PANEL, SIDEBAR } from './layout-state'
import { Resizer } from './Resizer'

type Props = {
    layout: LayoutState
    dispatch: Dispatch<LayoutAction>
    pane: 'sidebar' | 'panel'
    scale: number
}

/** The drag handle between the chat and the sidebar or the right panel. */
export function PaneResizer({ layout, dispatch, pane, scale }: Props) {
    return pane === 'sidebar' ? (
        <Resizer
            label="Resize sidebar"
            scale={scale}
            edge="end"
            value={layout.sidebarWidth}
            min={SIDEBAR.min}
            max={SIDEBAR.max}
            onChange={value => dispatch({ type: 'sidebar_width', value })}
        />
    ) : (
        <Resizer
            label="Resize panel"
            scale={scale}
            edge="start"
            value={layout.panelWidth}
            min={PANEL.min}
            max={PANEL.max}
            onChange={value => dispatch({ type: 'panel_width', value })}
        />
    )
}
