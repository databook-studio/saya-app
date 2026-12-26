import type { HelperFacts, SessionSummary } from '@saya/acp-client'
import { buildDiff } from '../utils/diff-lines'
import { baseName } from '../utils/format'
import { reviewTitle } from './review-turn'
import type { SessionListState, SessionView, ToolCallView, TranscriptItem } from './types'

/**
 * The title the sidebar and header show: the engine's (live, else the list's), else the first
 * question. The app's own rename is applied by the callers and always wins over all of these.
 */
export function sessionTitle(view: SessionView | undefined, summary?: SessionSummary): string {
    // A helper goes by the name it had while it ran, not by the start of its prompt.
    const helper = summary?.helper ?? view?.readOnly?.helper
    const title = helper?.description || view?.title || summary?.title
    if (title) return reviewTitle(title) ? 'Review' : title
    const asked = view?.items.find(i => i.kind === 'user')
    return asked?.kind === 'user' && asked.text ? asked.text : 'New chat'
}

/**
 * The tool calls this app saw run, in the order they started. Steps replayed with a reopened
 * chat are history: they are no part of its activity or its changes.
 */
export function toolsInOrder(view: SessionView | undefined): ToolCallView[] {
    if (!view) return []
    return view.items.flatMap((item: TranscriptItem) => {
        const tool = item.kind === 'tool' ? view.tools[item.toolCallId] : undefined
        return tool && !tool.replayed ? [tool] : []
    })
}

export interface ChangedFile {
    toolId: string
    path: string
    status: ToolCallView['status']
    oldText: string | null
    newText: string
    added: number
    removed: number
}

/** Files the engine reported as edited, from the diffs of edit tool calls. Nothing is guessed. */
export function changedFiles(view: SessionView | undefined): ChangedFile[] {
    const out: ChangedFile[] = []
    for (const tool of toolsInOrder(view)) {
        for (const item of tool.content) {
            if (item.type !== 'diff') continue
            const diff = buildDiff(item.oldText, item.newText)
            const counts = diff.status === 'too_large' ? { added: 0, removed: 0 } : diff
            out.push({
                toolId: tool.id,
                path: item.path,
                status: tool.status,
                oldText: item.oldText,
                newText: item.newText,
                added: counts.added,
                removed: counts.removed,
            })
        }
    }
    return out
}

export interface WorkspaceGroup {
    cwd: string
    name: string
    sessions: SessionRow[]
}

export interface SessionRow {
    sessionId: string
    title: string
    cwd: string
    updatedAt: string | undefined
    isOpen: boolean
    /** Set on a helper's row: the chat that started it. */
    parentId?: string
    /** What the engine saved of that helper. */
    helper?: HelperFacts
}

const helperOf = (parentId: string | undefined, helper: HelperFacts | undefined) =>
    parentId ? { parentId, ...(helper ? { helper } : {}) } : {}

const time = (iso: string | undefined) => (iso ? Date.parse(iso) || 0 : Number.MAX_SAFE_INTEGER)

/**
 * Sessions grouped by working folder: open ones and recorded ones merged, newest first.
 * The current folder is always listed first, even when it has no session yet.
 */
export function groupSessions(
    list: SessionListState,
    open: readonly SessionView[],
    current: string
): WorkspaceGroup[] {
    const recorded = list.status === 'ready' ? list.items : []
    const rows: SessionRow[] = open.map(view => {
        const known = recorded.find(s => s.sessionId === view.sessionId)
        return {
            sessionId: view.sessionId,
            title: sessionTitle(view, known),
            cwd: view.cwd || known?.cwd || current,
            updatedAt: known?.updatedAt,
            isOpen: true,
            ...helperOf(
                known?.parentSessionId ?? view.readOnly?.parentSessionId,
                known?.helper ?? view.readOnly?.helper
            ),
        }
    })
    for (const s of recorded) {
        if (open.some(v => v.sessionId === s.sessionId)) continue
        rows.push({
            sessionId: s.sessionId,
            title: s.helper?.description ?? s.title ?? 'Untitled chat',
            cwd: s.cwd,
            updatedAt: s.updatedAt,
            isOpen: false,
            ...helperOf(s.parentSessionId, s.helper),
        })
    }
    const groups = new Map<string, SessionRow[]>()
    if (current) groups.set(current, [])
    for (const row of rows) groups.set(row.cwd, [...(groups.get(row.cwd) ?? []), row])
    const out = [...groups].map(([cwd, sessions]) => ({
        cwd,
        name: baseName(cwd),
        sessions: sessions.sort((a, b) => time(b.updatedAt) - time(a.updatedAt)),
    }))
    const newest = (g: WorkspaceGroup) => time(g.sessions[0]?.updatedAt)
    return out.sort((a, b) =>
        a.cwd === current ? -1 : b.cwd === current ? 1 : newest(b) - newest(a)
    )
}

/** Keeps the sessions whose title contains the query, and the groups that still have any. */
export function filterGroups(groups: WorkspaceGroup[], query: string): WorkspaceGroup[] {
    const q = query.trim().toLowerCase()
    if (!q) return groups
    return groups
        .map(g => ({ ...g, sessions: g.sessions.filter(s => s.title.toLowerCase().includes(q)) }))
        .filter(g => g.sessions.length > 0)
}

export interface ContextFigures {
    percent: number
    used: number
    size: number
}

/** Used share of the context window, only when the engine reported both numbers. */
export function contextFigures(usage: SessionView['usage']): ContextFigures | undefined {
    if (!usage || usage.size <= 0) return undefined
    const ratio = Math.min(1, Math.max(0, usage.used / usage.size))
    return { percent: Math.round(ratio * 100), used: usage.used, size: usage.size }
}
