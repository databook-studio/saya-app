import type { PermissionRequest, Worker, WorkerStatus } from '@saya/acp-client'
import { endedAtOf, type ChildMap, type ChildSession } from './children'

/** Folds a worker the team surface reported into the map; what the announcement said stays. */
export function withWorker(
    children: ChildMap,
    parentId: string,
    w: Worker,
    now: number = Date.now()
): ChildMap {
    const prev = children[w.id]
    // An update older than the one applied is stale; an engine without seq is taken as it comes.
    if (w.seq !== undefined && prev?.seq !== undefined && w.seq < prev.seq) return children
    const {
        step: _s,
        files: _f,
        elapsedMs: _e,
        hasChanges: _h,
        tokens: _t,
        endedAt: _x,
        ...kept
    } = prev ?? {}
    const next = {
        ...kept,
        id: w.id,
        parentId: prev?.parentId ?? parentId,
        title: prev?.title || w.label || 'Worker',
        status: w.status,
        background: w.background,
        skills: w.skills,
        allowWrite: w.allowWrite,
        files: w.files,
        startedAt: prev?.startedAt ?? now,
        updatedAt: now,
    } as ChildSession
    if (w.label) next.label = w.label
    for (const key of ['profile', 'provider', 'model', 'agentType', 'step'] as const)
        if (w[key] !== undefined) next[key] = w[key]
    if (w.elapsedMs !== undefined) next.elapsedMs = w.elapsedMs
    if (w.hasChanges !== undefined) next.hasChanges = w.hasChanges
    if (w.tokens !== undefined) next.tokens = w.tokens
    if (w.stopped !== undefined) next.stopped = w.stopped
    if (w.seq !== undefined) next.seq = w.seq
    const endedAt = endedAtOf(prev, w.status, now)
    if (endedAt !== undefined) next.endedAt = endedAt
    return { ...children, [w.id]: next }
}

/** Shows the status a control returned; everything else the worker reported stays. */
export function withStatus(
    children: ChildMap,
    id: string,
    status: WorkerStatus,
    now: number = Date.now()
): ChildMap {
    const prev = children[id]
    if (!prev) return children
    const { endedAt: _x, ...kept } = prev
    const next: ChildSession = { ...kept, status, updatedAt: now }
    const endedAt = endedAtOf(prev, status, now)
    if (endedAt !== undefined) next.endedAt = endedAt
    return { ...children, [id]: next }
}

/** The background workers of one chat, in the order they appeared. */
export const workersOf = (children: ChildMap, parentId: string): ChildSession[] =>
    Object.values(children).filter(c => c.parentId === parentId && c.background === true)

/** How long a worker has worked, at `now`: the engine's figure plus the time since it said so. */
export function elapsedOf(c: ChildSession, now: number): number {
    if (c.elapsedMs !== undefined)
        return c.elapsedMs + (c.status === 'running' ? Math.max(0, now - (c.updatedAt ?? now)) : 0)
    return Math.max(0, (c.endedAt ?? now) - (c.startedAt ?? now))
}

/** The chats that own a worker waiting for the person's approval. */
export function waitingParents(children: ChildMap): ReadonlySet<string> {
    return new Set(
        Object.values(children)
            .filter(c => c.background === true && c.status === 'waiting_approval')
            .map(c => c.parentId)
    )
}

/**
 * The chat an approval is shown in. A worker's request belongs to the lead's chat, which is
 * where the person is looking: it is routed there whichever of the two ids the engine used.
 */
export function routeOf(
    request: Pick<PermissionRequest, 'sessionId' | 'worker'>,
    children: ChildMap
): string {
    if (!request.worker) return request.sessionId
    const child = children[request.worker.id] ?? children[request.sessionId]
    return child?.parentId ?? request.sessionId
}
