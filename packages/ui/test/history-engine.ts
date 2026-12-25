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
    /** Why a delete of this chat is refused until it is forced. */
    const refusals = new Map<string, string>()
    engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: {
            ...INIT.agentCapabilities,
            sessionCapabilities: { close: {}, list: {}, ...(remove ? { delete: {} } : {}) },
        },
    }))
    engine.on('session/close', () => ({}))
    engine.on('session/load', () => ({ modes: MODES, configOptions: [] }))
    engine.on('session/list', params => {
        const { cwd, cursor } = params as { cwd?: string; cursor?: string }
        const all = records.filter(r => cwd === undefined || r.cwd === cwd)
        const from = Number(cursor ?? 0)
        const sessions = all.slice(from, from + pageSize)
        const next = from + pageSize
        return next < all.length ? { sessions, nextCursor: String(next) } : { sessions }
    })
    engine.on('session/delete', params => {
        const { sessionId, _meta } = params as {
            sessionId: string
            _meta?: { saya?: { force?: boolean } }
        }
        const reason = refusals.get(sessionId)
        if (reason && !_meta?.saya?.force) {
            const frame = [...engine.received].reverse().find(f => f.method === 'session/delete')!
            const error = { code: -32602, message: `refused: ${reason}`, data: { reason } }
            queueMicrotask(() => engine.send({ id: frame.id, error }))
            return SILENT
        }
        const at = records.findIndex(r => r.sessionId === sessionId)
        if (at >= 0) records.splice(at, 1)
        return {}
    })
    return { ...setup, records, refusals }
}
