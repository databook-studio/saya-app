/** The ends of a link, drawn pointing right with the tip at the origin, then turned. */
import type { Marker } from './model'
import { shape, type Palette } from './svg'

export function marker(kind: Marker, palette: Palette): string {
    const line = { stroke: palette.line, 'stroke-width': 1.4, fill: 'none' }
    const solid = { fill: palette.line }
    const hollow = { ...line, fill: palette.bg }
    const path = (d: string, look: Record<string, string | number>) => shape('path', { d, ...look })
    const ring = (cx: number) => shape('ellipse', { cx, cy: 0, rx: 4, ry: 4, ...hollow })
    const bar = (x: number) => path(`M${x} -6V6`, line)
    const crow = path('M-10 0L0 -6M-10 0L0 6', line)
    switch (kind) {
        case 'none':
            return ''
        case 'arrow':
            return path('M0 0L-9 -4.5L-9 4.5Z', solid)
        case 'triangle':
            return path('M0 0L-12 -7L-12 7Z', hollow)
        case 'circle':
            return ring(-4)
        case 'cross':
            return path('M-10 -5L-1 4M-10 5L-1 -4', line)
        case 'diamond':
            return path('M0 0L-8 -5L-16 0L-8 5Z', hollow)
        case 'filled-diamond':
            return path('M0 0L-8 -5L-16 0L-8 5Z', solid)
        case 'one':
            return bar(-7) + bar(-12)
        case 'zero-one':
            return bar(-7) + ring(-15)
        case 'many':
            return crow + bar(-13)
        case 'zero-many':
            return crow + ring(-15)
    }
}
