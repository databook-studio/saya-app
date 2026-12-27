/** The only writer of a picture. It can emit shapes and words: no link, script, style or
    reference, and every word is escaped. */
import { HIDDEN } from './text'

export type Theme = 'light' | 'dark'

export const PALETTES = {
    light: {
        bg: '#ffffff',
        node: '#f7f7f7',
        border: '#767676',
        text: '#1a1a1a',
        muted: '#555555',
        line: '#5f5f5f',
        group: '#f0f0f0',
        note: '#fff6d6',
    },
    dark: {
        bg: '#1c1c1c',
        node: '#2a2a2a',
        border: '#8c8c8c',
        text: '#eeeeee',
        muted: '#b8b8b8',
        line: '#a8a8a8',
        group: '#232323',
        note: '#3d361f',
    },
} as const

export type Palette = (typeof PALETTES)[Theme]

export const LINE_HEIGHT = 17
const FONT = 'system-ui, -apple-system, Segoe UI, sans-serif'

const ESCAPES: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
}
/** Also drops what no picture can hold, whatever path the words took to get here. */
const escape = (text: string) => text.replace(HIDDEN, '').replace(/[&<>"']/g, c => ESCAPES[c]!)

type Attributes = Record<string, string | number | undefined>

/** Attribute names and values come from the drawing code; numbers are rounded. */
const attributes = (given: Attributes) =>
    Object.entries(given)
        .filter(([, value]) => value !== undefined)
        .map(([name, value]) => {
            const shown = typeof value === 'number' ? Math.round(value * 10) / 10 : value!
            return ` ${name}="${escape(String(shown))}"`
        })
        .join('')

export const shape = (tag: 'rect' | 'path' | 'ellipse', given: Attributes): string =>
    `<${tag}${attributes(given)}/>`

/** Lines of words, the first baseline just below `top`. */
export function words(
    lines: readonly string[],
    x: number,
    top: number,
    fill: string,
    extra: Attributes = {}
): string {
    return lines
        .map((line, i) => {
            const at = {
                x,
                y: top + i * LINE_HEIGHT + 12.5,
                fill,
                'text-anchor': 'middle',
                ...extra,
            }
            return `<text${attributes(at)}>${escape(line)}</text>`
        })
        .join('')
}

export const turned = (x: number, y: number, degrees: number, inside: string): string =>
    `<g${attributes({ transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${degrees.toFixed(1)})` })}>${inside}</g>`

export interface Drawing {
    svg: string
    width: number
    height: number
}

export function picture(width: number, height: number, palette: Palette, body: string[]): Drawing {
    const w = Math.ceil(width)
    const h = Math.ceil(height)
    const head = attributes({
        width: w,
        height: h,
        viewBox: `0 0 ${w} ${h}`,
        'font-family': FONT,
        'font-size': 13,
    })
    const back = shape('rect', { width: w, height: h, fill: palette.bg })
    const svg = `<svg xmlns="http://www.w3.org/2000/svg"${head}>${back}${body.join('')}</svg>`
    return { svg, width: w, height: h }
}
