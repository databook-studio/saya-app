/** `erDiagram` read into a graph of entities and their relationships. */
import { Graph, LIMITS, refuse, type Direction, type Marker, type Node } from './model'
import { opened } from './source'
import { label, unquote } from './text'

const IGNORED = /^(classDef|class|style|accTitle|accDescr|title)\b/
const NAME = String.raw`("[^"]*"|[\p{L}\p{N}_-]+)(?:\[([^\]]*)\])?`
const RELATION = new RegExp(
    `^${NAME}\\s*(\\|o|\\|\\||\\}o|\\}\\|)(--|\\.\\.)(o\\||\\|\\||o\\{|\\|\\{)\\s*${NAME}\\s*:(.*)$`,
    'u'
)
const ENTITY = new RegExp(`^${NAME}\\s*(\\{\\s*\\}?)?$`, 'u')

const ENDS: Record<string, Marker> = {
    '||': 'one',
    '|o': 'zero-one',
    'o|': 'zero-one',
    '}|': 'many',
    '|{': 'many',
    '}o': 'zero-many',
    'o{': 'zero-many',
}

function entity(graph: Graph, name: string, alias: string | undefined): Node {
    const made = graph.node(unquote(name))
    if (made.rows.length === 0) made.rows = [[]]
    if (alias) made.label = label(alias)
    return made
}

export function er(lines: string[]): Graph {
    const graph = new Graph()
    let inside: Node | undefined
    for (const text of opened(lines.slice(1))) {
        if (inside) {
            if (text === '}') inside = undefined
            else {
                if (inside.rows[0]!.length >= LIMITS.rows) refuse('large')
                inside.rows[0]!.push(...label(text.replace(/"/g, '')))
            }
            continue
        }
        const way = /^direction\s+(TB|BT|LR|RL)$/.exec(text)
        const relation = RELATION.exec(text)
        const declared = ENTITY.exec(text)
        if (way) graph.direction = way[1] as Direction
        else if (IGNORED.test(text)) continue
        else if (relation) {
            const [, a, aka, tail, body, head, b, bka, words] = relation
            entity(graph, a!, aka)
            entity(graph, b!, bka)
            graph.link({
                from: unquote(a!),
                to: unquote(b!),
                line: body === '..' ? 'dotted' : 'solid',
                tail: ENDS[tail!]!,
                head: ENDS[head!]!,
                label: label(words!),
            })
        } else if (declared) {
            const made = entity(graph, declared[1]!, declared[2])
            if (declared[3] === '{') inside = made
        } else refuse('syntax')
    }
    graph.finish()
    return graph
}
