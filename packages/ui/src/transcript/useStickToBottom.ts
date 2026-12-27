import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

const THRESHOLD = 32

/**
 * Keeps a scroll container pinned to its end while the user is at the end, and stops
 * following as soon as they scroll up. `version` changes whenever content is added; `sent`
 * changes when the user sends a message, which always brings the end back into view.
 */
export function useStickToBottom(
    ref: RefObject<HTMLElement | null>,
    version: unknown,
    sent?: string
) {
    const stuck = useRef(true)
    const [atBottom, setAtBottom] = useState(true)

    const onScroll = useCallback(() => {
        const el = ref.current
        if (!el) return
        const near = el.scrollHeight - el.scrollTop - el.clientHeight <= THRESHOLD
        stuck.current = near
        setAtBottom(near)
    }, [ref])

    const seen = useRef(sent)
    useLayoutEffect(() => {
        if (seen.current !== sent && sent !== undefined) {
            stuck.current = true
            setAtBottom(true)
        }
        seen.current = sent
        const el = ref.current
        if (el && stuck.current) el.scrollTop = el.scrollHeight
    }, [ref, version, sent])

    // Rows that are laid out late (off-screen rows are measured only when they come near)
    // change the content height without a new item: follow that too while at the end.
    useEffect(() => {
        const el = ref.current
        const content = el?.firstElementChild
        if (!el || !content || typeof ResizeObserver === 'undefined') return
        const observer = new ResizeObserver(() => {
            if (stuck.current) el.scrollTop = el.scrollHeight
        })
        observer.observe(content)
        // A line that appears above the message box makes the space itself smaller.
        observer.observe(el)
        return () => observer.disconnect()
    }, [ref])

    const jump = useCallback(() => {
        const el = ref.current
        if (!el) return
        stuck.current = true
        setAtBottom(true)
        el.scrollTop = el.scrollHeight
    }, [ref])

    return { atBottom, onScroll, jump }
}
