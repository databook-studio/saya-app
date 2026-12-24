import { findMath, type Formula, type Range } from './find-math'

/** The parts of a Markdown tree node this file reads and writes. */
interface Node {
    type: string
    value?: string
    url?: string
    title?: string | null
    alt?: string | null
    children?: Node[]
    data?: Record<string, unknown>
    position?: { start: { offset?: number }; end: { offset?: number } }
}

/** Private-use characters that hold a formula's place while the rest is read as Markdown. */
const MARK = /\uE000(\d+)\uE001/g
const RESERVED = /[\uE000\uE001]/g

/** Code and addresses are not searched: a dollar there is just a dollar. */
function untouchable(node: Node, source: string, out: Range[]): void {
    const start = node.position?.start.offset ?? 0
    const end = node.position?.end.offset ?? 0
    if (['code', 'inlineCode', 'html', 'definition', 'image'].includes(node.type))
        out.push([start, end])
    else if (node.type === 'link') {
        // `[words](address)`: the words are searched, the address is not.
        const words = node.children?.at(-1)?.position?.end.offset
        if (source[start] === '[' && words !== undefined) out.push([words, end])
        else out.push([start, end, source[start] !== '<'])
    }
    for (const child of node.children ?? []) untouchable(child, source, out)
}

const element = (formula: Formula, original: string): Node => ({
    type: 'formula',
    data: {
        hName: 'span',
        hProperties: {
            className: ['saya-math'],
            'data-tex': formula.tex,
            'data-source': original,
            ...(formula.display ? { 'data-display': 'true' } : {}),
        },
        hChildren: [{ type: 'text', value: original }],
    },
})

/** Puts the formulas where their marks ended up; a mark in an address goes back to words. */
function restore(node: Node, formulas: Formula[], source: string): void {
    const original = (n: string) => source.slice(formulas[+n]!.start, formulas[+n]!.end)
    for (const key of ['value', 'url', 'title', 'alt'] as const) {
        const text = node[key]
        if (typeof text === 'string' && node.type !== 'text')
            node[key] = text.replace(MARK, (_, n: string) => original(n))
    }
    if (!node.children) return
    node.children = node.children.flatMap(child => {
        if (child.type !== 'text') {
            restore(child, formulas, source)
            return [child]
        }
        return child
            .value!.split(MARK)
            .map((part, i) =>
                i % 2 ? element(formulas[+part]!, original(part)) : { type: 'text', value: part }
            )
            .filter(part => part.type !== 'text' || part.value !== '')
    })
}

type Parser = (document: string, file: unknown) => Node

/**
 * Formulas are taken out before Markdown reads the text, so `_`, `*` and `\[` inside them are
 * left alone. The text is read once to learn where code is, and again with the formulas marked.
 */
export function remarkFormulas(this: unknown): void {
    const processor = this as { parser: Parser }
    const parse = processor.parser
    processor.parser = (document, file) => {
        const source = String(document).replace(RESERVED, '\uFFFD')
        const tree = parse(source, file)
        if (!/\$|\\[([]/.test(source)) return tree
        const skip: Range[] = []
        untouchable(tree, source, skip)
        const formulas = findMath(source, skip)
        if (formulas.length === 0) return tree
        let marked = ''
        let from = 0
        formulas.forEach((formula, i) => {
            marked += `${source.slice(from, formula.start)}\uE000${i}\uE001`
            from = formula.end
        })
        const read = parse(marked + source.slice(from), file)
        restore(read, formulas, source)
        return read
    }
}
