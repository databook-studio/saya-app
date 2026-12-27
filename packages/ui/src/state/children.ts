import type { ChildSessionNotice, HelperStop, LimitKind, WorkerStatus } from '@saya/acp-client'

/** A worker the model started: its own chat under the one that started it. */
export interface ChildSession {
    id: string
    parentId: string
    title: string
    /** Workers report four of these; a team engine reports the others for its workers. */
    status: WorkerStatus
    /** What the worker reported, one line; only on a finished worker. */
    summary?: string
    /** A background worker of the chat's team (engines with a team surface). */
    background?: boolean
    /** The name a worker's card shows; the title when the engine named none. */
    label?: string
    profile?: string
    provider?: string
    model?: string
    agentType?: string
    skills?: string[]
    allowWrite?: boolean
    /** Live detail from the version 2 team surface. */
    step?: string
    files?: string[]
    elapsedMs?: number
    hasChanges?: boolean
    tokens?: { input: number; output: number }
    /** What cut it off, as the engine says. */
    stopped?: HelperStop
    /** It ended while this spending limit was reached. */
    limit?: LimitKind
    /** The seq of the last worker update applied: an update with a lower one is stale. */
    seq?: number
    /** When this side first heard of it, last heard of it, and saw it finish (ms). */
    startedAt?: number
    updatedAt?: number
    endedAt?: number
}

export type ChildMap = Readonly<Record<string, ChildSession>>

/** Words for each status: the tooltip and the screen-reader label of a worker row. */
export const CHILD_LABEL: Record<WorkerStatus, string> = {
    queued: 'Worker queued',
    running: 'Worker running',
    waiting_approval: 'Worker waiting for approval',
    paused: 'Worker paused',
    done: 'Worker finished',
    failed: 'Worker failed',
    cancelled: 'Worker cancelled',
}

export const isFinished = (status: WorkerStatus): boolean =>
    status === 'done' || status === 'failed' || status === 'cancelled'

/** The time a child ended: kept when it already had, set when it just did, none while it lives. */
export const endedAtOf = (prev: ChildSession | undefined, status: WorkerStatus, now: number) =>
    isFinished(status) ? (prev?.endedAt ?? now) : undefined

const WORKER_KEYS = ['label', 'profile', 'provider', 'model', 'agentType'] as const

/** Folds one announcement in. The row keeps its place; the engine's words replace ours. */
export function withChild(
    children: ChildMap,
    notice: ChildSessionNotice,
    now: number = Date.now()
): ChildMap {
    const prev = children[notice.childSessionId]
    const { endedAt: _old, ...kept } = prev ?? { startedAt: now }
    const next = {
        ...kept,
        id: notice.childSessionId,
        parentId: notice.parentSessionId,
        title: notice.title || prev?.title || 'Worker',
        status: notice.status,
        updatedAt: now,
    } as ChildSession
    const endedAt = endedAtOf(prev, notice.status, now)
    if (endedAt !== undefined) next.endedAt = endedAt
    if (notice.summary !== undefined) next.summary = notice.summary
    if (notice.stopped !== undefined) next.stopped = notice.stopped
    if (notice.background !== undefined) next.background = notice.background
    if (notice.allowWrite !== undefined) next.allowWrite = notice.allowWrite
    if (notice.skills !== undefined) next.skills = notice.skills
    for (const key of WORKER_KEYS) if (notice[key] !== undefined) next[key] = notice[key]
    return { ...children, [next.id]: next }
}

/** A turn the user cancelled ends its foreground workers that are still running. */
export function cancelChildrenOf(
    children: ChildMap,
    parentId: string,
    now: number = Date.now()
): ChildMap {
    let changed = false
    const out: Record<string, ChildSession> = {}
    for (const [id, child] of Object.entries(children)) {
        // A background worker outlives the turn: cancelling the turn does not end it.
        const stop = child.parentId === parentId && child.status === 'running' && !child.background
        if (stop) changed = true
        out[id] = stop ? { ...child, status: 'cancelled', endedAt: now } : child
    }
    return changed ? out : children
}
