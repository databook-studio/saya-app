/** `graph` / `flowchart` read into a graph. Styling, links and clicks are passed over. */
import { Graph, refuse, type Direction, type Edge, type Marker, type Shape } from './model'
import { label, unquote } from './text'

const IGNORED = /^(style|classDef|class|click|linkStyle|accTitle|accDescr|title|direction)\b/
const ID = /^[\p{L}\p{N}_]+(?:[-.][\p{L}\p{N}_]+)*/u

/** Opening and closing marks of each shape, the longer openings first. */
const SHAPES: [string, string[], Shape][] = [
    ['(((', [')))'], 'circle'],
    ['((', ['))'], 'circle'],
    ['([', ['])'], 'stadium'],
    ['[[', [']]'], 'subroutine'],
    ['[(', [')]'], 'cylinder'],
    ['[/', ['/]', '\\]'], 'rect'],
    ['[\\', ['\\]', '/]'], 'rect'],
    ['{{', ['}}'], 'hexagon'],
    ['[', [']'], 'rect'],
    ['(', [')'], 'round'],
    ['{', ['}'], 'diamond'],
    ['>', [']'], 'rect'],
]

/** `-- text -->`, `== text ==>`, `-. text .->` */
const TEXT_LINK = /^(--|==|-\.)\s+([^|]{1,300}?)\s+(-->|---|==>|===|\.->|\.-)/
const LINK = /^\s*(<|x(?=-)|o(?=-))?(~~~|-{2,}|={2,}|-\.{1,3}-)(>|x|o)?/

const HEADS: Record<string, Marker> = { '>': 'arrow', '<': 'arrow', x: 'cross', o: 'circle' }

const lineOf = (body: string): Edge['line'] =>
    body.startsWith('~')
        ? 'hidden'
        : body.startsWith('=')
          ? 'thick'
          : body.includes('.')
            ? 'dotted'
            : 'solid'

/** Splits on `;`, except inside quotes, brackets and link text. */
function statements(line: string): string[] {
    const out: string[] = []
    let depth = 0
    let quoted = false
    let start = 0
    for (let i = 0; i < line.length; i++) {
        const c = line[i]!
        if (c === '"') quoted = !quoted
        else if (quoted) continue
        else if ('[({'.includes(c)) depth++
        else if ('])}'.includes(c)) depth--
        else if (c === ';' && depth <= 0) {
            out.push(line.slice(start, i))
            start = i + 1
        }
    }
    out.push(line.slice(start))
    return out.map(s => s.trim()).filter(Boolean)
}

/** One node, with its shape and words if given. Returns its name and what follows. */
function node(graph: Graph, text: string): [string, string] {
    const id = ID.exec(text)?.[0] ?? refuse('syntax')
    let rest = text.slice(id.length)
    const made = graph.node(id)
    const shape = SHAPES.find(([open]) => rest.startsWith(open))
    if (shape) {
        const [open, closes, kind] = shape
        const body = rest.slice(open.length)
        const quoted = body.startsWith('"') ? body.indexOf('"', 1) : -1
        const found = closes
            .map(close => ({ close, at: body.indexOf(close, quoted + 1) }))
            .filter(c => c.at >= 0)
            .sort((a, b) => a.at - b.at)[0]
        if (!found) return refuse('syntax')
        made.shape = kind
        made.label = label(body.slice(0, found.at))
        rest = body.slice(found.at + found.close.length)
    }
    return [id, rest.replace(/^:::[\w-]+/, '')]
}

/** `a & b` */
function group(graph: Graph, text: string): [string[], string] {
    const ids: string[] = []
    let rest = text
    for (;;) {
        const [id, after] = node(graph, rest.trimStart())
        ids.push(id)
        rest = after.trimStart()
        if (!rest.startsWith('&')) return [ids, rest]
        rest = rest.slice(1)
    }
}

function link(text: string): [Omit<Edge, 'from' | 'to'>, string] {
    const worded = TEXT_LINK.exec(text)
    if (worded) {
        const [all, open, words, close] = worded
        const head = close!.endsWith('>') ? 'arrow' : 'none'
        const line = lineOf(open!)
        return [{ label: label(words!), line, head, tail: 'none' }, text.slice(all.length)]
    }
    const found = LINK.exec(text)
    const [all, tail, body, head] = found ?? refuse('syntax')
    // `--` alone only opens a worded link.
    if (!head && body!.length < 3) refuse('syntax')
    let rest = text.slice(all.length).trimStart()
    let words: string[] = []
    if (rest.startsWith('|')) {
        const end = rest.indexOf('|', 1)
        if (end < 0) refuse('syntax')
        words = label(rest.slice(1, end))
        rest = rest.slice(end + 1)
    }
    const edge = {
        label: words,
        line: lineOf(body!),
        head: HEADS[head ?? ''] ?? 'none',
        tail: HEADS[tail ?? ''] ?? 'none',
    }
    return [edge, rest]
}

function statement(graph: Graph, text: string): void {
    let [from, rest] = group(graph, text)
    while (rest) {
        const [edge, after] = link(rest)
        const [to, next] = group(graph, after)
        for (const a of from) for (const b of to) graph.link({ ...edge, from: a, to: b })
        from = to
        rest = next
    }
}

function subgraph(graph: Graph, text: string): void {
    const titled = /^([^[\s"]+)\s*\[(.*)\]$/.exec(text)
    const id = titled?.[1] ?? unquote(text)
    graph.enter(id || `group ${graph.groups.size}`, label(titled?.[2] ?? text))
}

export function flowchart(lines: string[]): Graph {
    const graph = new Graph()
    const [header, ...first] = statements(lines[0]!)
    const way = header!.split(/\s+/)[1]
    graph.direction = way === 'TD' || !way ? 'TB' : (way as Direction)
    if (!['TB', 'BT', 'LR', 'RL'].includes(graph.direction)) graph.direction = 'TB'
    // A styling line is passed over whole: its `;` does not start a statement.
    const rest = lines.slice(1).flatMap(line => (IGNORED.test(line) ? [] : statements(line)))
    for (const text of [...first, ...rest]) {
        const sub = /^subgraph\b\s*(.*)$/.exec(text)
        if (sub) subgraph(graph, sub[1]!)
        else if (text === 'end') graph.leave()
        else if (!IGNORED.test(text)) statement(graph, text)
    }
    graph.finish()
    return graph
}
