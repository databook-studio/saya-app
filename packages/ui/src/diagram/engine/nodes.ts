/** How big a node is, and how it is drawn, centred on a point. */
import type { Node } from './model'
import { LINE_HEIGHT, shape, words, type Palette } from './svg'
import { widest } from './text'

const PAD = 14

export function sizeOf(node: Node): { width: number; height: number } {
    if (node.shape === 'start' || node.shape === 'end') return { width: 18, height: 18 }
    if (node.shape === 'bar') return { width: 60, height: 8 }
    const rows = node.rows.flat()
    let width = Math.max(widest(node.label), widest(rows)) + PAD * 2
    let height = node.label.length * LINE_HEIGHT + PAD
    for (const section of node.rows) height += section.length * LINE_HEIGHT + 8
    if (node.shape === 'diamond') return { width: width * 1.35 + 12, height: height * 1.5 + 12 }
    if (node.shape === 'circle') width = height = Math.max(width, height)
    if (node.shape === 'hexagon' || node.shape === 'stadium') width += 18
    if (node.shape === 'subroutine') width += 14
    if (node.shape === 'cylinder') height += 14
    return { width: Math.max(width, 44), height }
}

function outline(node: Node, x: number, y: number, w: number, h: number, palette: Palette) {
    const [left, top, right, bottom] = [x - w / 2, y - h / 2, x + w / 2, y + h / 2]
    const look = {
        fill: node.shape === 'note' ? palette.note : palette.node,
        stroke: palette.border,
        'stroke-width': 1.2,
    }
    const box = (rx: number) => shape('rect', { x: left, y: top, width: w, height: h, rx, ...look })
    const round = (rx: number, ry: number, fill: string) =>
        shape('ellipse', { cx: x, cy: y, rx, ry, ...look, fill })
    const path = (d: string) => shape('path', { d, ...look })
    switch (node.shape) {
        case 'start':
            return round(8, 8, palette.line)
        case 'end':
            return round(9, 9, palette.bg) + round(4.5, 4.5, palette.line)
        case 'bar':
            return shape('rect', { x: left, y: top, width: w, height: h, fill: palette.line })
        case 'circle':
            return round(w / 2, h / 2, look.fill)
        case 'diamond':
            return path(`M${x} ${top}L${right} ${y}L${x} ${bottom}L${left} ${y}Z`)
        case 'hexagon':
            return path(
                `M${left + 12} ${top}H${right - 12}L${right} ${y}L${right - 12} ${bottom}H${left + 12}L${left} ${y}Z`
            )
        case 'cylinder':
            return (
                path(
                    `M${left} ${top + 7}C${left} ${top - 2} ${right} ${top - 2} ${right} ${top + 7}V${bottom - 7}C${right} ${bottom + 2} ${left} ${bottom + 2} ${left} ${bottom - 7}Z`
                ) +
                path(
                    `M${left} ${top + 7}C${left} ${top + 16} ${right} ${top + 16} ${right} ${top + 7}`
                )
            )
        case 'subroutine':
            return box(2) + path(`M${left + 7} ${top}V${bottom}M${right - 7} ${top}V${bottom}`)
        case 'stadium':
            return box(h / 2)
        case 'round':
            return box(9)
        default:
            return box(3)
    }
}

export function drawNode(node: Node, x: number, y: number, palette: Palette): string {
    const { width, height } = sizeOf(node)
    let out = outline(node, x, y, width, height, palette)
    if (node.shape === 'start' || node.shape === 'end' || node.shape === 'bar') return out
    const rows = node.rows.length
    const title = node.label.length * LINE_HEIGHT
    const nudge = node.shape === 'cylinder' ? 4 : 0
    let top = rows ? y - height / 2 + PAD / 2 : y - title / 2 + nudge
    out += words(node.label, x, top, palette.text, rows ? { 'font-weight': 600 } : {})
    top += title + 2
    for (const section of node.rows) {
        out += shape('path', {
            d: `M${x - width / 2} ${top + 2}H${x + width / 2}`,
            stroke: palette.border,
        })
        out += words(section, x - width / 2 + PAD, top + 4, palette.text, {
            'text-anchor': 'start',
        })
        top += section.length * LINE_HEIGHT + 8
    }
    return out
}
