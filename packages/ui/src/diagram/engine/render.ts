/** One source to one picture, or why not. Runs in the worker. */
import { classes } from './classes'
import { er } from './er'
import { flowchart } from './flowchart'
import { drawGraph } from './graph-draw'
import { KIND_NAMES, kindOfHeader, type Kind } from './kind'
import { LIMITS, Refused, refuse, type Graph, type Why } from './model'
import { drawSequence } from './sequence-draw'
import { sequence } from './sequence'
import { sourceLines } from './source'
import { state } from './state'
import { PALETTES, type Drawing, type Palette, type Theme } from './svg'

export type Rendered = ({ ok: true; kind: string } & Drawing) | { ok: false; why: Why }

const GRAPHS: Record<Exclude<Kind, 'sequence'>, (lines: string[]) => Graph> = {
    flowchart,
    state,
    class: classes,
    er,
}

function drawing(kind: Kind, lines: string[], palette: Palette): Drawing {
    if (kind === 'sequence') return drawSequence(sequence(lines), palette)
    return drawGraph(GRAPHS[kind](lines), palette)
}

export function render(source: string, theme: Theme): Rendered {
    try {
        const lines = sourceLines(source)
        const kind = kindOfHeader(lines[0] ?? '') ?? refuse('kind')
        const made = drawing(kind, lines, PALETTES[theme])
        if (made.svg.length > LIMITS.output || Math.max(made.width, made.height) > LIMITS.side)
            refuse('large')
        return { ok: true, kind: KIND_NAMES[kind], ...made }
    } catch (error) {
        return { ok: false, why: error instanceof Refused ? error.why : 'syntax' }
    }
}
