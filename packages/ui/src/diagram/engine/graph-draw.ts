/** A graph laid out and drawn. The layout library sees made-up names, never the model's. */
import { graphlib, layout } from '@dagrejs/dagre'
import { ended, type Box, type Point } from './ends'
import { marker } from './markers'
import type { Edge, Graph } from './model'
import { drawNode, sizeOf } from './nodes'
import { LINE_HEIGHT, picture, shape, turned, words, type Drawing, type Palette } from './svg'
import { widest, widthOf } from './text'

function laidOut(graph: Graph) {
    const g = new graphlib.Graph({ compound: true, multigraph: true })
    g.setGraph({ rankdir: graph.direction, nodesep: 36, ranksep: 52, marginx: 16, marginy: 16 })
    g.setDefaultEdgeLabel(() => ({}))
    const keys = new Map([...graph.nodes.keys()].map((id, i) => [id, `n${i}`]))
    const groups = new Map([...graph.groups.keys()].map((id, i) => [id, `g${i}`]))
    const used = new Set<string>()
    for (const node of graph.nodes.values())
        for (let id = node.group; id; id = graph.groups.get(id)?.parent) used.add(id)
    for (const id of used) g.setNode(groups.get(id)!, {})
    for (const id of used) {
        const parent = graph.groups.get(id)!.parent
        if (parent) g.setParent(groups.get(id)!, groups.get(parent)!)
    }
    for (const [id, node] of graph.nodes) {
        g.setNode(keys.get(id)!, sizeOf(node))
        if (node.group) g.setParent(keys.get(id)!, groups.get(node.group)!)
    }
    graph.edges.forEach((edge, i) => {
        const label = edge.label.length
            ? { width: widest(edge.label) + 12, height: edge.label.length * LINE_HEIGHT + 4 }
            : { width: 0, height: 0 }
        g.setEdge(keys.get(edge.from)!, keys.get(edge.to)!, { ...label, labelpos: 'c' }, `e${i}`)
    })
    layout(g)
    return { g, keys, groups, used }
}

/** Degrees from `a` towards `b`. */
const heading = (a: Point, b: Point) => (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI

const lengthOf = (path: readonly Point[]) =>
    path.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - path[i]!.x, p.y - path[i]!.y), 0)

/** The point `distance` along a line of straight pieces. */
function along(path: readonly Point[], distance: number): Point {
    let left = distance
    for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1]!, path[i]!]
        const length = Math.hypot(b.x - a.x, b.y - a.y)
        if (length >= left && length > 0)
            return {
                x: a.x + ((b.x - a.x) * left) / length,
                y: a.y + ((b.y - a.y) * left) / length,
            }
        left -= length
    }
    return path.at(-1)!
}

function drawEdge(edge: Edge, points: Point[], at: Partial<Point>, palette: Palette) {
    if (edge.line === 'hidden' || points.length < 2) return { line: '', label: '' }
    const d = points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join('')
    const [first, second] = [points[0]!, points[1]!]
    const [last, before] = [points.at(-1)!, points.at(-2)!]
    let line = shape('path', {
        d,
        fill: 'none',
        stroke: palette.line,
        'stroke-width': edge.line === 'thick' ? 3 : 1.4,
        'stroke-dasharray': edge.line === 'dotted' ? '4 4' : undefined,
    })
    line += turned(last.x, last.y, heading(before, last), marker(edge.head, palette))
    line += turned(first.x, first.y, heading(second, first), marker(edge.tail, palette))
    let label = ''
    const tag = (lines: readonly string[], x: number, y: number) => {
        const width = widest(lines) + 8
        const height = lines.length * LINE_HEIGHT
        const back = { x: x - width / 2, y: y - height / 2, width, height, fill: palette.bg }
        label += shape('rect', back) + words(lines, x, y - height / 2, palette.muted)
    }
    if (edge.label.length && at.x !== undefined && at.y !== undefined) tag(edge.label, at.x, at.y)
    const beside = (text: string, path: readonly Point[]) => {
        // Near its own end, so the two ends' words stay apart, and beside the end's mark.
        const { x, y } = along(path, Math.min(24, lengthOf(path) * 0.3))
        tag([text], x + widthOf(text) / 2 + 11, y)
    }
    if (edge.tailText) beside(edge.tailText, points)
    if (edge.headText) beside(edge.headText, [...points].reverse())
    return { line, label }
}

export function drawGraph(graph: Graph, palette: Palette): Drawing {
    const { g, keys, groups, used } = laidOut(graph)
    const depth = (id: string): number => {
        const parent = graph.groups.get(id)!.parent
        return parent ? depth(parent) + 1 : 0
    }
    const body: string[] = []
    for (const id of [...used].sort((a, b) => depth(a) - depth(b))) {
        const box = g.node(groups.get(id)!) as Box
        const [x, y] = [box.x - box.width / 2, box.y - box.height / 2]
        const look = { fill: palette.group, stroke: palette.border, 'stroke-dasharray': '3 3' }
        body.push(shape('rect', { x, y, width: box.width, height: box.height, rx: 6, ...look }))
        const title = graph.groups.get(id)!.title.slice(0, 1)
        // At the left, where the lines coming in from above do not cross it.
        const left = { 'text-anchor': 'start', 'font-weight': 600 }
        body.push(words(title, x + 8, y + 2, palette.muted, left))
    }
    const boxes = new Map([...graph.nodes.keys()].map(id => [id, g.node(keys.get(id)!) as Box]))
    const end = (id: string) => ({ shape: graph.nodes.get(id)!.shape, box: boxes.get(id)! })
    const edges = graph.edges.map((edge, i) => {
        const found = g.edge({
            v: keys.get(edge.from)!,
            w: keys.get(edge.to)!,
            name: `e${i}`,
        }) as { points?: Point[]; x?: number; y?: number }
        const [from, to] = [end(edge.from), end(edge.to)]
        const others = [...boxes.values()].filter(box => box !== from.box && box !== to.box)
        const points = found.points ?? []
        const path = points.length < 2 ? points : ended(points, from, to, graph.direction, others)
        return drawEdge(edge, path, found, palette)
    })
    body.push(...edges.map(e => e.line))
    for (const [id, node] of graph.nodes) {
        const at = boxes.get(id)!
        body.push(drawNode(node, at.x, at.y, palette))
    }
    body.push(...edges.map(e => e.label))
    const size = g.graph() as { width?: number; height?: number }
    // Room for words set beside a line's end, which the layout does not count.
    const extra = graph.edges.some(e => e.tailText || e.headText) ? 40 : 0
    return picture((size.width ?? 0) + extra, size.height ?? 0, palette, body)
}
