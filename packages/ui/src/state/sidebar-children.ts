import type { WorkerStatus } from '@saya/acp-client'
import { CHILD_LABEL, type ChildMap } from './children'
import { cutOffText, shownStatus, type HelperEnd } from './helper-end'
import type { WorkspaceGroup } from './selectors'

/** A worker's row, nested under the chat that started it. */
export interface ChildRow {
    sessionId: string
    title: string
    status: WorkerStatus
    /** What the worker reported, one line. */
    summary?: string
    /** What cut it off, for its mark. */
    reason?: string
    cwd: string
    active: boolean
}

function marksOf(end: HelperEnd): Pick<ChildRow, 'status' | 'reason'> {
    const why = cutOffText(end)
    return { status: shownStatus(end), ...(why ? { reason: `${CHILD_LABEL.paused}: ${why}` } : {}) }
}

/**
 * Takes the workers out of the folders' own lists and returns them by parent. A worker is known
 * from the engine's announcements while it runs, and from the list's `parentSessionId` after a
 * relaunch, with how it ended where the engine saved that (else it counts as finished). One whose parent is not
 * listed stays an ordinary row, so it is never hidden.
 */
export function nestChildren(
    groups: WorkspaceGroup[],
    children: ChildMap,
    activeId: string | undefined
): { groups: WorkspaceGroup[]; kids: ReadonlyMap<string, ChildRow[]> } {
    const rows = groups.flatMap(g => g.sessions)
    const cwdOf = new Map(rows.map(r => [r.sessionId, r.cwd]))
    const kids = new Map<string, ChildRow[]>()
    const nested = new Set<string>()
    const add = (parentId: string, row: ChildRow) => {
        kids.set(parentId, [...(kids.get(parentId) ?? []), row])
        nested.add(row.sessionId)
    }
    for (const child of Object.values(children)) {
        const parentCwd = cwdOf.get(child.parentId)
        if (parentCwd === undefined) continue
        add(child.parentId, {
            sessionId: child.id,
            title: child.title,
            ...marksOf(child),
            ...(child.summary !== undefined ? { summary: child.summary } : {}),
            cwd: cwdOf.get(child.id) ?? parentCwd,
            active: child.id === activeId,
        })
    }
    for (const row of rows) {
        if (nested.has(row.sessionId) || !row.parentId || !cwdOf.has(row.parentId)) continue
        add(row.parentId, {
            sessionId: row.sessionId,
            title: row.title,
            ...marksOf(row.helper ?? { status: 'done' }),
            cwd: row.cwd,
            active: row.sessionId === activeId,
        })
    }
    return {
        groups: groups.map(g => ({
            ...g,
            sessions: g.sessions.filter(r => !nested.has(r.sessionId)),
        })),
        kids,
    }
}
