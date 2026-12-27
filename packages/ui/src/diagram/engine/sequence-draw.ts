/** Participants across the top, their lines down, and each event on its own row. */
import { marker } from './markers'
import type { Sequence, Event } from './sequence'
import { LINE_HEIGHT, picture, shape, turned, words, type Drawing, type Palette } from './svg'
import { widest, widthOf } from './text'

const EDGE = 16
const HEAD = 36

/** Where each participant's line stands: far enough apart for the words between them. */
function columns(found: Sequence): { at: number[]; width: number } {
    const widths = found.names.map(name => Math.max(widest(name) + 28, 80))
    const gaps = widths.map((w, i) => (w + (widths[i + 1] ?? w)) / 2 + 30)
    let left = 0
    let right = 0
    for (const e of found.events) {
        if (e.type === 'message') {
            const [a, b] = [Math.min(e.from, e.to), Math.max(e.from, e.to)]
            const need = widest(e.text) + 30
            const last = found.names.length - 1
            if (a === b) {
                if (a === last) right = Math.max(right, need + 40)
                else gaps[a] = Math.max(gaps[a]!, need + 40)
            } else for (let i = a; i < b; i++) gaps[i] = Math.max(gaps[i]!, need / (b - a))
        } else if (e.type === 'note') {
            const need = widest(e.text) + 30
            if (e.side === 'left') left = Math.max(left, need)
            if (e.side === 'right') right = Math.max(right, need)
        }
    }
    const at = [EDGE + Math.max(left, 0) + widths[0]! / 2]
    for (let i = 1; i < widths.length; i++) at.push(at[i - 1]! + gaps[i - 1]!)
    return { at, width: at.at(-1)! + Math.max(widths.at(-1)! / 2, right) + EDGE }
}

export function drawSequence(found: Sequence, palette: Palette): Drawing {
    const { at, width } = columns(found)
    const line = { stroke: palette.line, 'stroke-width': 1.3, fill: 'none' }
    const box = { fill: palette.node, stroke: palette.border }
    const titleHeight = found.title.length * LINE_HEIGHT
    const headHeight = Math.max(HEAD, ...found.names.map(n => n.length * LINE_HEIGHT + 14))
    const top = EDGE + titleHeight
    let y = top + headHeight + 14
    const under: string[] = []
    const over: string[] = []
    const blocks: { y: number; depth: number }[] = []
    const active = new Map<number, number[]>()
    const bar = (who: number, from: number) =>
        under.push(shape('rect', { x: at[who]! - 5, y: from, width: 10, height: y - from, ...box }))

    /** A block's words at its left, on a patch that the lifelines pass behind. */
    const caption = (e: { word: string; text: string }, x: number, more = {}) => {
        const name = e.text ? `${e.word} [${e.text}]` : e.word
        const back = { x: x - 3, y: y + 1, width: widest([name]) + 10, height: LINE_HEIGHT }
        over.push(shape('rect', { ...back, fill: palette.bg }))
        over.push(words([name], x, y + 2, palette.muted, { 'text-anchor': 'start', ...more }))
    }

    const event = (e: Event) => {
        const inset = blocks.length * 6
        if (e.type === 'open') {
            blocks.push({ y, depth: blocks.length })
            caption(e, EDGE / 2 + inset + 8, { 'font-weight': 600 })
            y += 26
        } else if (e.type === 'divide') {
            const d = `M${EDGE / 2 + inset - 6} ${y}H${width - EDGE / 2 - inset + 6}`
            over.push(
                shape('path', { d, ...line, stroke: palette.border, 'stroke-dasharray': '5 4' })
            )
            caption(e, EDGE / 2 + inset + 2)
            y += 26
        } else if (e.type === 'close') {
            const open = blocks.pop()!
            const x = EDGE / 2 + open.depth * 6
            const look = { fill: 'none', stroke: palette.border, rx: 4 }
            over.push(
                shape('rect', { x, y: open.y, width: width - x * 2, height: y - open.y, ...look })
            )
            y += 10
        } else if (e.type === 'active') {
            const stack = active.get(e.who) ?? []
            active.set(e.who, stack)
            if (e.on) stack.push(y - 8)
            else if (stack.length) bar(e.who, stack.pop()!)
        } else if (e.type === 'note') {
            const span = widest(e.text) + 20
            const between = at[e.to]! - at[e.from]!
            const w = e.side === 'over' ? Math.max(span, Math.abs(between) + 40) : span
            const x =
                e.side === 'left'
                    ? at[e.from]! - w - 10
                    : e.side === 'right'
                      ? at[e.from]! + 10
                      : (at[e.from]! + at[e.to]!) / 2 - w / 2
            const height = e.text.length * LINE_HEIGHT + 8
            over.push(
                shape('rect', {
                    x,
                    y,
                    width: w,
                    height,
                    fill: palette.note,
                    stroke: palette.border,
                })
            )
            over.push(words(e.text, x + w / 2, y + 4, palette.text))
            y += height + 12
        } else {
            const [a, b] = [at[e.from]!, at[e.to]!]
            const self = e.from === e.to
            const textX = self ? a + 12 : (a + b) / 2
            over.push(words(e.text, textX, y, palette.text, self ? { 'text-anchor': 'start' } : {}))
            y += e.text.length * LINE_HEIGHT + 6
            const dash = e.dashed ? '5 4' : undefined
            const end = self ? a + 5 : b + (b > a ? -1 : 1)
            const d = self ? `M${a} ${y}h34v18H${a + 5}` : `M${a} ${y}H${end}`
            over.push(shape('path', { d, ...line, 'stroke-dasharray': dash }))
            const tipY = self ? y + 18 : y
            const turn = self || b < a ? 180 : 0
            const head =
                e.head === 'open'
                    ? shape('path', { d: 'M-9 -5L0 0L-9 5', ...line })
                    : marker(e.head, palette)
            over.push(turned(end, tipY, turn, head))
            y += self ? 30 : 14
        }
    }
    found.events.forEach(event)
    while (blocks.length) event({ type: 'close' })
    for (const [who, stack] of active) for (const from of stack) bar(who, from)

    const lifelines: string[] = []
    const heads: string[] = []
    found.names.forEach((name, i) => {
        const x = at[i]!
        const d = `M${x} ${top + headHeight}V${y}`
        lifelines.push(shape('path', { d, stroke: palette.border, 'stroke-dasharray': '2 3' }))
        const w = Math.max(widest(name) + 28, 80)
        heads.push(
            shape('rect', { x: x - w / 2, y: top, width: w, height: headHeight, rx: 6, ...box })
        )
        const textTop = top + (headHeight - name.length * LINE_HEIGHT) / 2
        heads.push(words(name, x, textTop, palette.text))
    })
    const title = found.title.length
        ? words(found.title, width / 2, EDGE / 2, palette.text, { 'font-weight': 600 })
        : ''
    const full = Math.max(width, widthOf(found.title.join(' ')) + EDGE * 2)
    return picture(full, y + EDGE, palette, [title, ...lifelines, ...under, ...heads, ...over])
}
