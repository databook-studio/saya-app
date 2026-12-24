import type { SessionView, UnreadKind } from './types'

/** What the alerts are computed from: nothing the user has already seen is in it. */
export interface AlertInput {
    activeId: string | undefined
    /** A second chat in view beside the active one (split view). */
    alsoVisible?: string | undefined
    unread: Record<string, UnreadKind>
    needsYou: ReadonlySet<string>
    /** The chats in `needsYou` that hold a question from the agent (the others wait on an approval). */
    asking?: ReadonlySet<string> | undefined
}

export type Alert =
    | { kind: 'approval'; sessionId: string }
    | { kind: 'question'; sessionId: string }
    | { kind: 'finished'; sessionId: string; outcome: 'done' | 'failed' }

export function alertInput(
    activeId: string | undefined,
    sessions: Record<string, SessionView>,
    needsYou: ReadonlySet<string>,
    alsoVisible?: string,
    asking?: ReadonlySet<string>
): AlertInput {
    const unread: Record<string, UnreadKind> = {}
    for (const view of Object.values(sessions))
        if (view.unread) unread[view.sessionId] = view.unread
    return { activeId, alsoVisible, unread, needsYou, asking }
}

/** Chats outside the view that need the user: an approval waits, or a turn ended unseen. */
export function needingYou(input: AlertInput): string[] {
    const ids = new Set([...input.needsYou, ...Object.keys(input.unread)])
    if (input.activeId) ids.delete(input.activeId)
    if (input.alsoVisible) ids.delete(input.alsoVisible)
    return [...ids]
}

/** What became true between two snapshots. Stopping a chat yourself is not worth a notification. */
export function newAlerts(prev: AlertInput, next: AlertInput): Alert[] {
    const out: Alert[] = []
    for (const sessionId of next.needsYou) {
        if (sessionId === next.activeId || sessionId === next.alsoVisible) continue
        const asks = next.asking?.has(sessionId) === true
        if (!prev.needsYou.has(sessionId))
            out.push({ kind: asks ? 'question' : 'approval', sessionId })
        else if (asks && prev.asking?.has(sessionId) !== true)
            out.push({ kind: 'question', sessionId })
    }
    for (const [sessionId, kind] of Object.entries(next.unread)) {
        if (prev.unread[sessionId] === kind || kind === 'stopped') continue
        out.push({ kind: 'finished', sessionId, outcome: kind })
    }
    return out
}
