import { useEffect, useRef, type RefObject } from 'react'
import type { PreviewArea, PreviewHost } from './host-types'

const same = (a: PreviewArea | undefined, b: PreviewArea): boolean =>
    a !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height

export function areaOf(element: Element): PreviewArea {
    const { left, top, width, height } = element.getBoundingClientRect()
    return { x: left, y: top, width, height }
}

/**
 * Keeps the host's page over `view` while `visible`: it follows the element's rectangle (a
 * panel resize or a sidebar change moves it without resizing it, so it is compared every frame)
 * and hides when not visible. Leaving destroys the page.
 */
export function usePreviewView(
    host: PreviewHost,
    view: RefObject<HTMLElement | null>,
    visible: boolean,
    loaded: boolean
): void {
    const last = useRef<PreviewArea | undefined>(undefined)
    const hidden = useRef(false)
    useEffect(() => {
        const element = view.current
        if (!loaded || !element) return
        if (!visible) {
            host.hide()
            hidden.current = true
            last.current = undefined
            return
        }
        let frame = 0
        const follow = () => {
            const area = areaOf(element)
            if (!same(last.current, area)) {
                last.current = area
                // Coming back from hidden shows the page again; otherwise only move it.
                if (hidden.current) {
                    hidden.current = false
                    void host.show(undefined, area).catch(() => undefined)
                } else host.bounds(area)
            }
            frame = requestAnimationFrame(follow)
        }
        follow()
        return () => cancelAnimationFrame(frame)
    }, [host, view, visible, loaded])
    useEffect(() => () => host.close(), [host])
}
