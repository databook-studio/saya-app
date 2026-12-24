/** Where a find looks: message bodies and step titles, including those still folded away. */
const SEARCHABLE =
    '.saya-user-text, .saya-md, .saya-thought-text, .saya-tool-title, .saya-find-title'
/** Labels inside them that are not part of what was said. */
const SKIP = '.saya-codeblock-head, .saya-sr-only'
/** A match never runs from one of these into the next. */
const BLOCK = 'p, li, td, th, pre, h1, h2, h3, h4, h5, h6, blockquote'

export const MAX_MATCHES = 1000

/** The text nodes of one searchable element, grouped into the blocks they read as. */
function blocksOf(unit: Element): Text[][] {
    const walker = document.createTreeWalker(unit, NodeFilter.SHOW_TEXT)
    const blocks: Text[][] = []
    let block: Element | null = null
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
        const parent = node.parentElement!
        if (parent.closest(SKIP)) continue
        const inside = parent.closest(BLOCK) ?? unit
        if (inside !== block || blocks.length === 0) blocks.push([])
        block = inside
        blocks[blocks.length - 1]!.push(node)
    }
    return blocks
}

/** The node holding the character at `offset` of the joined text, and where in it. */
function locate(nodes: readonly Text[], offset: number, end: boolean): [Text, number] {
    let left = offset
    for (const node of nodes) {
        if (left < node.length || (end && left === node.length)) return [node, left]
        left -= node.length
    }
    const last = nodes[nodes.length - 1]!
    return [last, last.length]
}

/** Every match of `query` under `root`, in reading order, ignoring case. Bounded. */
export function findRanges(root: Element, query: string): Range[] {
    const found: Range[] = []
    if (!query) return found
    const pattern = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu')
    for (const unit of Array.from(root.querySelectorAll(SEARCHABLE))) {
        for (const nodes of blocksOf(unit)) {
            const text = nodes.map(n => n.data).join('')
            for (const match of text.matchAll(pattern)) {
                const range = document.createRange()
                range.setStart(...locate(nodes, match.index, false))
                range.setEnd(...locate(nodes, match.index + match[0].length, true))
                found.push(range)
                if (found.length >= MAX_MATCHES) return found
            }
        }
    }
    return found
}
