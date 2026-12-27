import { fakeSetup, INIT, MODES, SILENT } from './fake-engine'

export interface Saved {
    sessionId: string
    cwd: string
    title: string
    updatedAt: string
}

/** `n` saved chats, newest first: c1 is the newest. */
export const saved = (n: number, cwd = '/work/notes'): Saved[] =>
    Array.from({ length: n }, (_, i) => ({
        sessionId: `c${i + 1}`,
        cwd,
        title: `Chat ${i + 1}`,
        updatedAt: new Date(Date.UTC(2026, 0, 1) - i * 60_000).toISOString(),
    }))

/** A scripted engine that pages its saved chats and, unless told not to, deletes them. */
export function historyEngine(
    records: Saved[],
    { pageSize = 50, remove = true }: { pageSize?: number; remove?: boolean } = {}
) {
    const setup = fakeSetup()
    const { engine } = setup
    /** Why a delete of this chat is refused. */
    const refusals = new Map<string, string>()
    engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: {
            ...INIT.agentCapabilities,
            sessionCapabilities: { close: {}, list: {}, ...(remove ? { delete: {} } : {}) },
            _meta: {
                saya: { sessionSearch: { minQueryChars: 2, maxQueryChars: 100, maxHits: 50 } },
            },
        },
    }))
    // Closing a chat stops its work; a chat at work elsewhere cannot be closed from here.
    engine.on('session/close', params => {
        const { sessionId } = params as { sessionId: string }
        if (refusals.get(sessionId) === 'running') refusals.delete(sessionId)
        return {}
    })
    engine.on('session/load', () => ({ modes: MODES, configOptions: [] }))
    engine.on('session/list', params => {
        const { cwd, cursor } = params as { cwd?: string; cursor?: string }
        const all = records.filter(r => cwd === undefined || r.cwd === cwd)
        const from = Number(cursor ?? 0)
        const sessions = all.slice(from, from + pageSize)
        const next = from + pageSize
        return next < all.length ? { sessions, nextCursor: String(next) } : { sessions }
    })
    /** Chats whose delete answers that it did not finish. */
    const unfinished = new Set<string>()
    engine.on('session/delete', params => {
        const { sessionId, _meta } = params as {
            sessionId: string
            _meta?: { saya?: { force?: boolean } }
        }
        const reason = refusals.get(sessionId)
        // Force gives up unapplied changes; it does not delete a chat that is still working.
        if (reason && (reason !== 'unappliedChanges' || !_meta?.saya?.force)) {
            const frame = [...engine.received].reverse().find(f => f.method === 'session/delete')!
            const error = { code: -32602, message: `refused: ${reason}`, data: { reason } }
            queueMicrotask(() => engine.send({ id: frame.id, error }))
            return SILENT
        }
        const at = records.findIndex(r => r.sessionId === sessionId)
        // Not offered in the list while a deletion is pending.
        if (at >= 0) records.splice(at, 1)
        return unfinished.has(sessionId) ? { _meta: { saya: { pending: 2 } } } : {}
    })
    return { ...setup, records, refusals, unfinished }
}
