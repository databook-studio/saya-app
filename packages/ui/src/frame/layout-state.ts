export type PaneId = 'changes' | 'tasks' | 'activity' | 'jobs' | 'files' | 'terminal' | 'preview'

export const SIDEBAR = { min: 200, max: 420, initial: 260 } as const
export const PANEL = { min: 280, max: 640, initial: 400 } as const

/** Below these widths the side panes start closed (the centre column needs room). */
export const NARROW = { sidebar: 900, panel: 1100 } as const

export interface LayoutState {
    sidebarOpen: boolean
    sidebarWidth: number
    panelOpen: boolean
    panelWidth: number
    /** The open pane; null shows the launcher list. */
    pane: PaneId | null
}

export type LayoutAction =
    | { type: 'toggle_sidebar' }
    | { type: 'toggle_panel' }
    | { type: 'show_sidebar' }
    | { type: 'sidebar_width'; value: number }
    | { type: 'panel_width'; value: number }
    | { type: 'open_pane'; pane: PaneId }
    | { type: 'show_pane'; pane: PaneId }
    | { type: 'launcher' }
    | { type: 'expand_panel' }
    | { type: 'fit'; width: number; keepPanel?: boolean }

export const clamp = (value: number, min: number, max: number): number =>
    Math.min(max, Math.max(min, Math.round(value)))

export const initialLayout = (init: Partial<LayoutState> = {}): LayoutState => ({
    sidebarOpen: true,
    sidebarWidth: SIDEBAR.initial,
    panelOpen: false,
    panelWidth: PANEL.initial,
    pane: null,
    ...init,
})

/** Pure layout transitions. Pressing a pane's shortcut again while it is shown closes the panel. */
export function layoutReducer(state: LayoutState, action: LayoutAction): LayoutState {
    switch (action.type) {
        case 'toggle_sidebar':
            return { ...state, sidebarOpen: !state.sidebarOpen }
        case 'show_sidebar':
            return { ...state, sidebarOpen: true }
        case 'toggle_panel':
            return { ...state, panelOpen: !state.panelOpen }
        case 'sidebar_width':
            return { ...state, sidebarWidth: clamp(action.value, SIDEBAR.min, SIDEBAR.max) }
        case 'panel_width':
            return { ...state, panelWidth: clamp(action.value, PANEL.min, PANEL.max) }
        case 'open_pane':
            return state.panelOpen && state.pane === action.pane
                ? { ...state, panelOpen: false }
                : { ...state, panelOpen: true, pane: action.pane }
        case 'show_pane':
            return { ...state, panelOpen: true, pane: action.pane }
        case 'launcher':
            return { ...state, panelOpen: true, pane: null }
        case 'expand_panel':
            return {
                ...state,
                panelWidth: state.panelWidth >= PANEL.max ? PANEL.initial : PANEL.max,
            }
        case 'fit':
            return {
                ...state,
                sidebarOpen: action.width >= NARROW.sidebar ? state.sidebarOpen : false,
                panelOpen:
                    action.width >= NARROW.panel || action.keepPanel ? state.panelOpen : false,
            }
    }
}
