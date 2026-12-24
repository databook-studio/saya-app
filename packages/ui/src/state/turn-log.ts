import type { StopReason, TurnUsage } from '@saya/acp-client'
import type { SessionAction } from './reducer'
import type { SessionView } from './types'

/** How one live turn went. History loaded from the engine carries no timing. */
export interface TurnRecord {
    /** The transcript item the turn's footer follows. */
    afterId: string
    ms: number
    /** Growth of the context window over the turn, when the engine reported usage. */
    tokens?: number
    stopReason: StopReason
    /** What the provider reported for this turn, when it reported anything. */
    usage?: TurnUsage
}

export interface TurnLog {
    startedAt?: number
    startUsed?: number
    turns: TurnRecord[]
    /** When each thinking block started and (once something else came) ended. */
    thoughts: Record<string, { start: number; end?: number }>
    openThought?: string
}

const EMPTY: TurnLog = { turns: [], thoughts: {} }

const closeThought = (log: TurnLog, now: number): TurnLog => {
    const id = log.openThought
    const open = id === undefined ? undefined : log.thoughts[id]
    if (id === undefined || !open) return log
    return {
        ...log,
        thoughts: { ...log.thoughts, [id]: { ...open, end: now } },
        openThought: undefined,
    }
}

/**
 * Adds timing to the view a reducer step produced. The only impurity is the clock, which
 * the caller may pass; it is read once per step.
 */
export function trackTurns(
    prev: SessionView,
    action: SessionAction,
    next: SessionView,
    now: number = Date.now()
): SessionView {
    const before = next.turnLog ?? EMPTY
    let log = before
    const thinking =
        action.type === 'update' && action.update.sessionUpdate === 'agent_thought_chunk'
    if (!thinking) log = closeThought(log, now)
    if (thinking) {
        const last = next.items[next.items.length - 1]
        if (last?.kind === 'thought' && log.openThought !== last.id) {
            log = {
                ...log,
                thoughts: { ...log.thoughts, [last.id]: log.thoughts[last.id] ?? { start: now } },
                openThought: last.id,
            }
        }
    }
    if (action.type === 'prompt_sent') {
        log = { ...log, startedAt: now, startUsed: next.usage?.used }
    } else if (action.type === 'prompt_failed') {
        log = { ...log, startedAt: undefined, startUsed: undefined }
    } else if (action.type === 'prompt_done') {
        const anchor = prev.items[prev.items.length - 1]
        const grown = next.usage ? next.usage.used - (log.startUsed ?? 0) : 0
        const record: TurnRecord | undefined =
            anchor && log.startedAt !== undefined
                ? {
                      afterId: anchor.id,
                      ms: Math.max(0, now - log.startedAt),
                      ...(grown > 0 ? { tokens: grown } : {}),
                      stopReason: action.stopReason,
                      ...(action.usage ? { usage: action.usage } : {}),
                  }
                : undefined
        log = {
            ...log,
            turns: record ? [...log.turns, record] : log.turns,
            startedAt: undefined,
            startUsed: undefined,
        }
    }
    return log === before ? next : { ...next, turnLog: log }
}
