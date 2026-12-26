/** `classDiagram` read into a graph of boxes with compartments. */
import { Graph, LIMITS, refuse, type Direction, type Marker, type Node } from './model'
import { opened } from './source'
import { label, unquote } from './text'

const IGNORED = /^(classDef|cssClass|style|click|callback|link|accTitle|accDescr|title)\b/
const NAME = '(`[^`]+`|[\\p{L}\\p{N}_-]+(?:~[^~\\s]*~)?)'
const RELATION = new RegExp(
    `^${NAME}\\s*(?:"([^"]*)")?\\s*(<\\||\\*|o|<)?(--|\\.\\.)(\\|>|\\*|o|>)?\\s*(?:"([^"]*)")?\\s*${NAME}\\s*(?::(.*))?$`,
    'u'
)
const DECLARED = new RegExp(
    `^class\\s+${NAME}\\s*(?:\\["([^"]*)"\\])?\\s*(?::::[\\w-]+)?\\s*(\\{\\s*\\}?)?$`,
    'u'
)
const MEMBER = new RegExp(`^${NAME}\\s*:(.*)$`, 'u')

const ENDS: Record<string, Marker> = {
    '<|': 'triangle',
    '|>': 'triangle',
    '*': 'filled-diamond',
    o: 'diamond',
    '<': 'arrow',
    '>': 'arrow',
}

/** `List~int~` is written `List<int>`. */
const generic = (text: string) => text.replace(/~([^~]*)~/g, '<$1>')

function named(graph: Graph, raw: string): Node {
    const name = raw.replace(/`/g, '')
    const id = name.split('~')[0]!
    const made = graph.node(id)
    if (made.rows.length === 0) made.rows = [[], []]
    if (name !== id) made.label = label(generic(name))
    return made
}

/** An attribute, or a method if it takes arguments; `<<interface>>` goes over the name. */
function member(of: Node, text: string): void {
    const words = generic(text.trim())
    if (!words) return
    if (/^<<.*>>$/.test(words)) of.label = [...label(words), of.label.at(-1)!]
    else {
        if (of.rows[0]!.length + of.rows[1]!.length >= LIMITS.rows) refuse('large')
        of.rows[words.includes('(') ? 1 : 0]!.push(...label(words))
    }
}

export function classes(lines: string[]): Graph {
    const graph = new Graph()
    let inside: Node | undefined
    let notes = 0
    for (const text of opened(lines.slice(1))) {
        if (inside) {
            if (text === '}') inside = undefined
            else member(inside, text)
            continue
        }
        const way = /^direction\s+(TB|BT|LR|RL)$/.exec(text)
        const space = /^namespace\s+([^\s{]+)\s*\{$/.exec(text)
        const note = /^note\s+(?:for\s+(\S+)\s+)?"([^"]*)"$/.exec(text)
        const annotation = /^(<<[^>]*>>)\s+(\S+)$/.exec(text)
        const declared = DECLARED.exec(text)
        const relation = RELATION.exec(text)
        if (way) graph.direction = way[1] as Direction
        else if (IGNORED.test(text)) continue
        else if (space) graph.enter(space[1]!, label(space[1]!))
        else if (text === '}') graph.leave()
        else if (note) {
            const id = `note ${++notes}`
            graph.node(id, 'note').label = label(note[2]!)
            if (note[1]) {
                named(graph, note[1])
                graph.link({ from: id, to: note[1], line: 'dotted', head: 'none' })
            }
        } else if (annotation) member(named(graph, annotation[2]!), annotation[1]!)
        else if (declared) {
            const [, name, words, opens] = declared
            const made = named(graph, name!)
            if (words) made.label = label(words)
            if (opens === '{') inside = made
        } else if (relation) {
            const [, a, tailText, tail, body, head, headText, b, words] = relation
            named(graph, a!)
            named(graph, b!)
            const id = (raw: string) => raw.replace(/`/g, '').split('~')[0]!
            graph.link({
                from: id(a!),
                to: id(b!),
                line: body === '..' ? 'dotted' : 'solid',
                tail: ENDS[tail ?? ''] ?? 'none',
                head: ENDS[head ?? ''] ?? 'none',
                tailText: tailText && unquote(tailText).slice(0, 20),
                headText: headText && unquote(headText).slice(0, 20),
                label: words?.trim() ? label(words) : [],
            })
        } else {
            const [, name, words] = MEMBER.exec(text) ?? refuse('syntax')
            member(named(graph, name!), words!)
        }
    }
    graph.finish()
    return graph
}
