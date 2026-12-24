import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { clearPaint, paint } from './find-paint'
import { findRanges } from './find-text'

/** Waits this long after the conversation changes before searching it again. */
const RESCAN_MS = 60

/**
 * Opens what folds the match away. True when a step group had to be opened, which renders
 * new elements: the match must then be found again before it can be scrolled to.
 */
function unfold(range: Range): boolean {
    const element = range.startContainer.parentElement
    if (!element) return false
    for (let box = element.closest('details'); box; box = box.parentElement!.closest('details'))
        box.open = true
    const group = element.closest('[data-find-closed]')?.closest('.saya-tool-group')
    const head = group?.querySelector<HTMLButtonElement>(':scope > button[aria-expanded="false"]')
    head?.click()
    return head !== undefined && head !== null
}

/** The first match at or below the top of what is on screen, else the last one above it. */
function nearest(ranges: readonly Range[], root: Element): number {
    const top = root.getBoundingClientRect().top
    const at = ranges.findIndex(
        r => (r.startContainer.parentElement?.getBoundingClientRect().top ?? 0) >= top
    )
    return at < 0 ? ranges.length - 1 : at
}

export interface Found {
    /** Zero-based position of the current match. */
    at: number
    total: number
    step: (by: 1 | -1) => void
}

/** Searches the conversation for `query` and keeps the matches up to date as it changes. */
export function useFind(container: RefObject<HTMLElement | null>, query: string): Found {
    const ranges = useRef<Range[]>([])
    const at = useRef(0)
    const reveal = useRef(false)
    const [state, setState] = useState({ at: 0, total: 0 })

    const show = useCallback((index: number, scroll: boolean) => {
        const list = ranges.current
        at.current = list.length ? (index + list.length) % list.length : 0
        const current = list[at.current]
        if (current && scroll) {
            if (unfold(current)) reveal.current = true
            else current.startContainer.parentElement?.scrollIntoView?.({ block: 'center' })
        }
        paint(list, current)
        setState({ at: at.current, total: list.length })
    }, [])

    useEffect(() => {
        const root = container.current
        if (!root) return
        const search = (index: number | undefined, scroll: boolean) => {
            ranges.current = findRanges(root, query)
            show(index ?? nearest(ranges.current, root), scroll)
        }
        search(undefined, true)
        let timer: ReturnType<typeof setTimeout> | undefined
        const observer = new MutationObserver(() => {
            timer ??= setTimeout(() => {
                timer = undefined
                const scroll = reveal.current
                reveal.current = false
                search(at.current, scroll)
            }, RESCAN_MS)
        })
        observer.observe(root, { childList: true, subtree: true, characterData: true })
        return () => {
            observer.disconnect()
            clearTimeout(timer)
            clearPaint()
        }
    }, [container, query, show])

    const step = useCallback((by: 1 | -1) => show(at.current + by, true), [show])
    return { ...state, step }
}
