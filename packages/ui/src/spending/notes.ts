import type { SpendingNotice, SpendingReport } from '@saya/acp-client'

/** What the engine said about spending, by the chat it was said in. */
export type SpendingNotes = Readonly<Record<string, readonly SpendingNotice[]>>

const MAX_NOTES = 4

/** What a note is about: a newer one about the same thing takes its place. */
export function noteKey(note: SpendingNotice): string {
    if (note.kind === 'near') return `near ${note.limit}`
    return note.kind === 'problem' ? `problem ${note.problem.code}` : `model ${note.model}`
}

export function withNote(notes: SpendingNotes, note: SpendingNotice): SpendingNotes {
    const others = (notes[note.sessionId] ?? []).filter(n => noteKey(n) !== noteKey(note))
    return { ...notes, [note.sessionId]: [...others, note].slice(-MAX_NOTES) }
}

export function withoutNote(notes: SpendingNotes, sessionId: string, key: string): SpendingNotes {
    const kept = (notes[sessionId] ?? []).filter(n => noteKey(n) !== key)
    return { ...notes, [sessionId]: kept }
}

/** What still holds, by what the engine says now. */
export function stillTrue(
    notes: readonly SpendingNotice[],
    report: SpendingReport
): SpendingNotice[] {
    const limited = Object.values(report.limits).some(limit => limit.amount !== undefined)
    return notes.flatMap((note): SpendingNotice[] => {
        if (note.kind === 'problem') return report.problem ? [note] : []
        if (note.kind === 'near') {
            const { state, amount } = report.limits[note.limit]
            if (state !== 'near' || amount === undefined) return []
            // The same line stays the same: it is not said again.
            return [amount === note.amount ? note : { ...note, amount }]
        }
        const priced = note.kind === 'noPrice' && report.prices.some(p => p.model === note.model)
        return limited && !priced ? [note] : []
    })
}
