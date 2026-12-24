const HIT = 'saya-find'
const NOW = 'saya-find-current'

let outlined: Element[] = []

/** The CSS Custom Highlight registry, where the webview has one. */
function registry(): Map<string, unknown> | undefined {
    if (typeof CSS === 'undefined' || typeof Highlight === 'undefined') return undefined
    return (CSS as unknown as { highlights?: Map<string, unknown> }).highlights
}

export function clearPaint(): void {
    registry()?.delete(HIT)
    registry()?.delete(NOW)
    for (const element of outlined) element.classList.remove('saya-find-hit', NOW)
    outlined = []
}

/**
 * Marks the matches without touching what React rendered: as highlights, or, without that API,
 * as an outline on the element holding each one.
 */
export function paint(ranges: readonly Range[], current: Range | undefined): void {
    clearPaint()
    if (!current) return
    const highlights = registry()
    if (highlights) {
        highlights.set(HIT, new Highlight(...ranges))
        highlights.set(NOW, new Highlight(current))
        return
    }
    const mark = (range: Range, name: string) => {
        const element = range.startContainer.parentElement
        if (!element) return
        element.classList.add(name)
        outlined.push(element)
    }
    for (const range of ranges) mark(range, 'saya-find-hit')
    mark(current, NOW)
}
