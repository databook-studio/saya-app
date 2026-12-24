import { isObj } from '../protocol/guards'

/** A step of a reopened chat (`_meta.saya.replayed`): what was kept of it. */
export interface ReplayedStep {
    /** A shell step's command as the approval showed it. */
    command?: string
    linesAdded: number
    linesRemoved: number
    /** On a turn's first step: how many older ones were not kept. */
    stepsDropped: number
}

/** The line a `remember` call saved (`_meta.saya.memory`). */
export interface SavedLine {
    id: string
    scope: 'everywhere' | 'project'
    text: string
    added: boolean
}

const count = (v: unknown) => (typeof v === 'number' && v > 0 ? Math.floor(v) : 0)

/** Display aids on a tool call: what this app cannot read is dropped, never a failed load. */
export function parseToolMeta(meta: unknown): { replayed?: ReplayedStep; saved?: SavedLine } {
    if (!isObj(meta) || !isObj(meta.saya)) return {}
    const saya = meta.saya
    const out: { replayed?: ReplayedStep; saved?: SavedLine } = {}
    if (saya.replayed === true) {
        out.replayed = {
            linesAdded: count(saya.linesAdded),
            linesRemoved: count(saya.linesRemoved),
            stepsDropped: count(saya.stepsDropped),
        }
        if (typeof saya.command === 'string') out.replayed.command = saya.command
    }
    const m = saya.memory
    if (isObj(m) && typeof m.id === 'string' && typeof m.text === 'string') {
        if (m.scope === 'everywhere' || m.scope === 'project')
            out.saved = { id: m.id, scope: m.scope, text: m.text, added: m.added === true }
    }
    return out
}
