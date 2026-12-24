import { useEffect, useReducer, useRef, type Dispatch } from 'react'
import {
    initialLayout,
    layoutReducer,
    NARROW,
    type LayoutAction,
    type LayoutState,
} from './layout-state'

/**
 * Pane sizes and visibility. Narrow windows start with the side panes closed; crossing a
 * breakpoint while resizing folds them away, and reopening them stays the user's choice.
 */
export function useLayout(
    root: HTMLElement | null,
    init?: Partial<LayoutState>,
    /** The text size as a factor: breakpoints are in scaled units. */
    scale = 1
): [LayoutState, Dispatch<LayoutAction>] {
    const [state, dispatch] = useReducer(layoutReducer, init, initialLayout)
    // The width last seen, kept across effect runs so that a larger text size folds panes too.
    const seen = useRef(Infinity)
    useEffect(() => {
        if (!root) return
        const keep = init?.panelOpen === true
        const fit = (physical: number) => {
            const width = physical / scale
            const last = seen.current
            const crossed = [NARROW.sidebar, NARROW.panel].some(
                limit => last !== Infinity && last >= limit && width < limit
            )
            const first = last === Infinity && width < NARROW.panel
            seen.current = width
            // A panel the host asked for at start stays; only later narrowing folds it.
            if (crossed || first) dispatch({ type: 'fit', width, keepPanel: first && keep })
        }
        fit(root.clientWidth || window.innerWidth)
        if (typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(entries => {
            const width = entries[0]?.contentRect.width
            if (width) fit(width)
        })
        observer.observe(root)
        return () => observer.disconnect()
    }, [root, init?.panelOpen, scale])
    return [state, dispatch]
}
