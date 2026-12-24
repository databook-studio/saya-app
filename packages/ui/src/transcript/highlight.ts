/** Blocks over this many characters are shown without colours. */
export const MAX_HIGHLIGHT_CHARS = 50 * 1024

/** A run of code and the one token class that colours it. */
export interface Segment {
    text: string
    className?: string
}

type Node = {
    type: string
    value?: string
    properties?: { className?: unknown }
    children?: Node[]
}

/** The grammars load on the first block that needs them, not with the app. */
type Lowlight = ReturnType<typeof import('lowlight').createLowlight>
let engine: Promise<Lowlight> | undefined
const load = () =>
    (engine ??= import('lowlight').then(({ common, createLowlight }) => createLowlight(common)))

/** The highlighter's tree as flat runs: only text and class names ever leave it. */
function flatten(nodes: readonly Node[], className: string | undefined, out: Segment[]): void {
    for (const node of nodes) {
        if (node.type === 'text') {
            const text = node.value ?? ''
            out.push(className ? { text, className } : { text })
        } else if (node.type === 'element') {
            const own = node.properties?.className
            flatten(node.children ?? [], Array.isArray(own) ? own.join(' ') : className, out)
        }
    }
}

/**
 * The code cut into coloured runs, or nothing when the language is not one of the common ones
 * or the code is too large.
 */
export async function highlight(code: string, language: string): Promise<Segment[] | undefined> {
    if (code.length > MAX_HIGHLIGHT_CHARS) return undefined
    const lowlight = await load()
    if (!lowlight.registered(language)) return undefined
    const out: Segment[] = []
    flatten(lowlight.highlight(language, code).children as Node[], undefined, out)
    return out
}
