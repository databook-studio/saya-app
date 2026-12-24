/** Where lines meet shapes. The layout ends every line on a box; most shapes are not one. */
import type { Direction, Shape } from './model'

export type Point = { x: number; y: number }
export type Box = Point & { width: number; height: number }

/** Points of an arc about (cx, cy), in degrees. */
function arc(cx: number, cy: number, rx: number, ry: number, from: number, to: number): Point[] {
    return Array.from({ length: 49 }, (_, i) => {
        const a = ((from + ((to - from) * i) / 48) * Math.PI) / 180
        return { x: cx + rx * Math.cos(a), y: cy + ry * Math.sin(a) }
    })
}

/** The outline as corners about the centre, the same figure the node is drawn as. */
function outline(shape: Shape, width: number, height: number): Point[] {
    const [w, h] = [width / 2, height / 2]
    const at = (x: number, y: number) => ({ x, y })
    switch (shape) {
        case 'diamond':
            return [at(0, -h), at(w, 0), at(0, h), at(-w, 0)]
        case 'circle':
            return arc(0, 0, w, h, 0, 360)
        case 'start':
            return arc(0, 0, 8, 8, 0, 360)
        case 'end':
            return arc(0, 0, 9, 9, 0, 360)
        case 'hexagon':
            return [
                at(12 - w, -h),
                at(w - 12, -h),
                at(w, 0),
                at(w - 12, h),
                at(12 - w, h),
                at(-w, 0),
            ]
        case 'stadium':
            return [...arc(w - h, 0, h, h, -90, 90), ...arc(h - w, 0, h, h, 90, 270)]
        case 'cylinder':
            // The lid and the base are curves reaching this far above and below the sides.
            return [...arc(0, 7 - h, w, 6.75, 180, 360), ...arc(0, h - 7, w, 6.75, 0, 180)]
        default:
            return [at(-w, -h), at(w, -h), at(w, h), at(-w, h)]
    }
}

/** Where a ray from inside the shape, its centre unless `from` says, leaves the outline. */
export function meet(shape: Shape, box: Box, toward: Point, from: Point = box): Point {
    const [dx, dy] = [toward.x - from.x, toward.y - from.y]
    const corners = outline(shape, box.width, box.height)
    for (let i = 0; i < corners.length; i++) {
        const [c, d] = [corners[i]!, corners[(i + 1) % corners.length]!]
        const a = { x: c.x + box.x - from.x, y: c.y + box.y - from.y }
        const [ex, ey] = [d.x - c.x, d.y - c.y]
        const turn = dx * ey - dy * ex
        if (Math.abs(turn) < 1e-9) continue
        const out = (a.x * ey - a.y * ex) / turn
        const along = (a.x * dy - a.y * dx) / turn
        if (out > 0 && along >= -1e-9 && along <= 1 + 1e-9)
            return { x: from.x + dx * out, y: from.y + dy * out }
    }
    return { x: from.x, y: from.y }
}

export interface End {
    shape: Shape
    box: Box
}

const crosses = (a: Point, b: Point, box: Box) =>
    Math.min(a.x, b.x) < box.x + box.width / 2 &&
    Math.max(a.x, b.x) > box.x - box.width / 2 &&
    Math.min(a.y, b.y) < box.y + box.height / 2 &&
    Math.max(a.y, b.y) > box.y - box.height / 2

/**
 * Moves the line's column beside `node` just clear of it, where it runs too near the node's
 * edge to meet it squarely either way.
 */
function cleared(path: Point[], column: number, node: End, across: 'x' | 'y'): Point[] {
    const half = (across === 'x' ? node.box.width : node.box.height) / 2
    const off = Math.abs(column - node.box[across])
    if (off <= half - 6 || off >= half + 8) return path
    const clear = node.box[across] + Math.sign(column - node.box[across]) * (half + 8)
    return path.map((p, i) =>
        i && i < path.length - 1 && Math.abs(p[across] - column) < 1 ? { ...p, [across]: clear } : p
    )
}

/**
 * The last piece of a line that runs back against the reading direction, made square to the
 * node it ends on: straight in where the line's column meets the node, else round a square
 * corner into its side. `from` is the way along `flow` the line lies from the node.
 */
function squared(path: Point[], node: End, flow: Direction, from: number, others: readonly Box[]) {
    const upright = flow === 'TB' || flow === 'BT'
    const [along, across] = upright ? (['y', 'x'] as const) : (['x', 'y'] as const)
    const column = path.at(-2)![across]
    const half = (upright ? node.box.width : node.box.height) / 2
    const off = Math.abs(column - node.box[across])
    const level = { x: node.box.x, y: node.box.y, [across]: column }
    const straight = off <= half
    const far = { ...level, [along]: node.box[along] + from * 1000 }
    const last = straight
        ? meet(node.shape, node.box, far, level)
        : meet(node.shape, node.box, level)
    if (!straight && others.some(box => crosses(level, last, box))) return path
    const kept = path.slice(1, -1).filter(p => (p[along] - node.box[along]) * from > 0)
    // The corner, or the point that keeps the last piece in the column.
    const turn = straight ? { ...last, [along]: last[along] + from * 12 } : level
    return [path[0]!, ...kept.filter(p => (p[along] - turn[along]) * from > 0), turn, last]
}

/** The layout's line with both ends moved onto the shapes themselves. */
export function ended(
    points: readonly Point[],
    from: End,
    to: End,
    flow: Direction,
    others: readonly Box[]
): Point[] {
    let path = [...points]
    path[0] = meet(from.shape, from.box, path[1]!)
    path[path.length - 1] = meet(to.shape, to.box, path.at(-2)!)
    const along = flow === 'TB' || flow === 'BT' ? 'y' : 'x'
    const sign = flow === 'TB' || flow === 'LR' ? 1 : -1
    const back = (from.box[along] - to.box[along]) * sign > 0
    if (!back || path.length < 3) return path
    // Both ends' columns are settled before either end is shaped.
    const across = along === 'y' ? 'x' : 'y'
    path = cleared(path, path.at(-2)![across], to, across)
    path = cleared(path, path[1]![across], from, across)
    path = squared(path, to, flow, sign, others)
    return squared(path.reverse(), from, flow, -sign, others).reverse()
}
