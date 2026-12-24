import { describe, expect, it } from 'vitest'
import { clamp, initialLayout, layoutReducer, NARROW, PANEL, SIDEBAR } from './layout-state'

const start = initialLayout()

describe('layoutReducer', () => {
    it('starts with the sidebar open, the panel closed and the launcher showing', () => {
        expect(start).toMatchObject({ sidebarOpen: true, panelOpen: false, pane: null })
        expect(initialLayout({ panelOpen: true, pane: 'tasks' })).toMatchObject({
            panelOpen: true,
            pane: 'tasks',
        })
    })

    it('toggles the sidebar and the panel, and can show the sidebar', () => {
        const closed = layoutReducer(start, { type: 'toggle_sidebar' })
        expect(closed.sidebarOpen).toBe(false)
        expect(layoutReducer(closed, { type: 'show_sidebar' }).sidebarOpen).toBe(true)
        expect(layoutReducer(start, { type: 'toggle_panel' }).panelOpen).toBe(true)
    })

    it('keeps widths inside their limits', () => {
        expect(layoutReducer(start, { type: 'sidebar_width', value: 10 }).sidebarWidth).toBe(
            SIDEBAR.min
        )
        expect(layoutReducer(start, { type: 'sidebar_width', value: 9999 }).sidebarWidth).toBe(
            SIDEBAR.max
        )
        expect(layoutReducer(start, { type: 'panel_width', value: 300.4 }).panelWidth).toBe(300)
        expect(clamp(5, 1, 3)).toBe(3)
    })

    it('can show a pane without ever closing it, for an action that needs it open', () => {
        const open = layoutReducer(start, { type: 'show_pane', pane: 'files' })
        expect(open).toMatchObject({ panelOpen: true, pane: 'files' })
        expect(layoutReducer(open, { type: 'show_pane', pane: 'files' })).toMatchObject({
            panelOpen: true,
            pane: 'files',
        })
    })

    it('opens a pane, and closes the panel when its own shortcut is used again', () => {
        const open = layoutReducer(start, { type: 'open_pane', pane: 'changes' })
        expect(open).toMatchObject({ panelOpen: true, pane: 'changes' })
        expect(layoutReducer(open, { type: 'open_pane', pane: 'tasks' })).toMatchObject({
            panelOpen: true,
            pane: 'tasks',
        })
        expect(layoutReducer(open, { type: 'open_pane', pane: 'changes' }).panelOpen).toBe(false)
    })

    it('shows the launcher and toggles between the default and the widest panel', () => {
        const open = layoutReducer(start, { type: 'open_pane', pane: 'activity' })
        expect(layoutReducer(open, { type: 'launcher' })).toMatchObject({
            pane: null,
            panelOpen: true,
        })
        const wide = layoutReducer(open, { type: 'expand_panel' })
        expect(wide.panelWidth).toBe(PANEL.max)
        expect(layoutReducer(wide, { type: 'expand_panel' }).panelWidth).toBe(PANEL.initial)
    })

    it('folds the side panes below the narrow breakpoints, unless the panel was asked for', () => {
        const open = { ...start, panelOpen: true }
        const narrow = layoutReducer(open, { type: 'fit', width: NARROW.sidebar - 1 })
        expect(narrow).toMatchObject({ sidebarOpen: false, panelOpen: false })
        const mid = layoutReducer(open, { type: 'fit', width: NARROW.panel - 1 })
        expect(mid).toMatchObject({ sidebarOpen: true, panelOpen: false })
        expect(
            layoutReducer(open, { type: 'fit', width: NARROW.panel - 1, keepPanel: true }).panelOpen
        ).toBe(true)
        expect(layoutReducer(open, { type: 'fit', width: 1600 })).toEqual(open)
    })
})
