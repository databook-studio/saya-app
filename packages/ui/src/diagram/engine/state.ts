/** `stateDiagram` read into a graph: states, transitions, composites and notes. */
import { Graph, refuse, type Direction } from './model'
import { label, unquote } from './text'

const IGNORED = /^(classDef|class|accTitle|accDescr|title|hide|scale|--$)/
const NAME = String.raw`(\[\*\]|[\p{L}\p{N}_.-]+)(?::::[\w-]+)?`
const MOVE = new RegExp(`^${NAME}\\s*-->\\s*${NAME}\\s*(?::(.*))?$`, 'u')
const DESCRIBED = new RegExp(`^${NAME}\\s*(?::(.*))?$`, 'u')

/** `[*]` is where its own composite starts or ends, so each composite has its own. */
function end(graph: Graph, name: string, side: 'start' | 'end'): string {
    if (name !== '[*]') {
        if (!graph.groups.has(name)) graph.node(name, 'round')
        return name
    }
    const id = `${side} of ${graph.group ?? ''}`
    graph.node(id, side).label = ['']
    return id
}

export function state(lines: string[]): Graph {
    const graph = new Graph()
    let note: { on: string; words: string[] } | undefined
    let notes = 0
    const pin = (on: string, words: string) => {
        const id = `note ${++notes}`
        graph.node(id, 'note').label = label(words)
        graph.link({ from: end(graph, on, 'start'), to: id, line: 'dotted', head: 'none' })
    }
    for (const text of lines.slice(1)) {
        if (note) {
            if (text === 'end note') {
                pin(note.on, note.words.join('\n'))
                note = undefined
            } else note.words.push(text)
            continue
        }
        const noted = /^note\s+(?:left|right)\s+of\s+([^\s:]+)\s*(?::(.*))?$/.exec(text)
        const declared = /^state\s+(?:"([^"]*)"\s+as\s+)?([^\s{<]+)\s*(<<\w+>>)?\s*(\{)?$/.exec(
            text
        )
        const way = /^direction\s+(TB|BT|LR|RL)$/.exec(text)
        const move = MOVE.exec(text)
        if (way) graph.direction = way[1] as Direction
        else if (IGNORED.test(text)) continue
        else if (noted) {
            if (noted[2] === undefined) note = { on: noted[1]!, words: [] }
            else pin(noted[1]!, noted[2])
        } else if (declared) {
            const [, words, id, mark, opens] = declared
            if (opens) graph.enter(id!, label(words ?? id!))
            else {
                const made = graph.node(id!, 'round')
                if (words) made.label = label(words)
                if (mark === '<<choice>>') Object.assign(made, { shape: 'diamond', label: [''] })
                else if (mark) Object.assign(made, { shape: 'bar', label: [''] })
            }
        } else if (text === '}') graph.leave()
        else if (move) {
            const [, from, to, words] = move
            graph.link({
                from: end(graph, from!, 'start'),
                to: end(graph, to!, 'end'),
                label: words?.trim() ? label(words) : [],
            })
        } else {
            const described = DESCRIBED.exec(text) ?? refuse('syntax')
            const [, id, words] = described
            const made = graph.node(unquote(id!), 'round')
            if (words?.trim()) made.label = label(words)
        }
    }
    graph.finish()
    return graph
}
