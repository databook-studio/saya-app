import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** The boxes that scroll inside a card. */
const BOXES = '.saya-plan-text, .saya-diff-body, pre'

/**
 * A scrolled box, and a line under it for as long as part of it is out of view: a scrollbar
 * may be hidden until used, and what is approved must not end without saying it goes on.
 */
export function InView({ lines, children }: { lines?: number; children: ReactNode }) {
    const ref = useRef<HTMLDivElement>(null)
    const [hidden, setHidden] = useState(false)
    useLayoutEffect(() => {
        const box = ref.current?.querySelector<HTMLElement>(BOXES)
        if (!box) return
        const measure = () => setHidden(box.scrollHeight > box.clientHeight + 1)
        measure()
        if (typeof ResizeObserver === 'undefined') return
        const watch = new ResizeObserver(measure)
        watch.observe(box)
        return () => watch.disconnect()
    }, [children])
    const all = lines && lines > 1 ? `all ${lines} lines` : 'all of it'
    return (
        <div ref={ref}>
            {children}
            {hidden && (
                <p className="saya-approval-note">
                    {`Part of this is out of view. Scroll to read ${all}.`}
                </p>
            )}
        </div>
    )
}
