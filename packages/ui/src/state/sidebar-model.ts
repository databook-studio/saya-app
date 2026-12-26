import { dangerousModeId } from './modes'
import { baseName } from '../utils/format'
import type { ChatMetaMap } from './meta-store'
import type { ChildMap } from './children'
import { groupSessions, type SessionRow } from './selectors'
import { nestChildren, type ChildRow } from './sidebar-children'
import { foldChatFolders } from './sidebar-folders'
import { orderGroups, orderRows } from './sidebar-order'
import { foldWorktrees, shortBranch, type WorktreeMap } from './worktrees'
import { chatStatus, type ChatStatus } from './status'
import type { SessionListState, SessionView } from './types'

export interface ChatRow extends SessionRow {
    status: ChatStatus
    pinned: boolean
    archived: boolean
    /** The worktree branch this chat works on, when the app made it a worktree. */
    branch?: string
    /** The workers this chat started, nested under it. */
    children?: ChildRow[]
    /** The chat is in the engine's dangerous (bypass) mode. */
    bypass?: true
}

export interface FolderGroup {
    cwd: string
    name: string
    sessions: ChatRow[]
}

/** Everything the sidebar draws: pinned chats, folders with their chats, archived chats. */
export interface SidebarModel {
    pinned: ChatRow[]
    groups: FolderGroup[]
    archived: ChatRow[]
}

export interface SidebarInput {
    list: SessionListState
    /** The sessions live in this app right now. */
    open: readonly SessionView[]
    /** The folder a new chat would start in, or empty when there is none. */
    current: string
    recent: readonly string[]
    meta: ChatMetaMap
    /** Sessions with an approval waiting. */
    needsYou: ReadonlySet<string>
    activeId: string | undefined
    /** Worktrees the host made, by folder; their chats are listed under the source repository. */
    worktrees?: WorktreeMap
    /** Where chats without a folder are kept: they are listed together. */
    chatsRoot?: string | undefined
    /** The workers the engine announced, by chat id. */
    children?: ChildMap
}

/**
 * The sidebar's rows from the engine's session list plus the live sessions, with the app's own
 * titles, pins and archive marks applied. Pure: the engine's data is only re-arranged.
 */
export function buildSidebar(input: SidebarInput): SidebarModel {
    const views = new Map(input.open.map(view => [view.sessionId, view]))
    const row = (base: SessionRow): ChatRow => {
        const kids = nested.kids.get(base.sessionId)
        const meta = input.meta[base.sessionId]
        const worktree = input.worktrees?.get(base.cwd)
        return {
            ...base,
            ...(worktree ? { branch: shortBranch(worktree.branch) } : {}),
            ...(kids ? { children: kids } : {}),
            ...(dangerousModeId(views.get(base.sessionId)?.modes) ? { bypass: true as const } : {}),
            title: meta?.title ?? base.title,
            pinned: meta?.pinned === true,
            archived: meta?.archived === true,
            status: chatStatus(views.get(base.sessionId), {
                needsYou: input.needsYou.has(base.sessionId),
                active: base.sessionId === input.activeId,
            }),
        }
    }
    const nested = nestChildren(
        foldChatFolders(
            foldWorktrees(
                groupSessions(input.list, input.open, input.current),
                input.worktrees ?? new Map()
            ),
            input.chatsRoot
        ),
        input.children ?? {},
        input.activeId
    )
    const folders = nested.groups
    const known = new Set(folders.map(g => g.cwd))
    for (const cwd of input.recent)
        if (!known.has(cwd)) folders.push({ cwd, name: baseName(cwd), sessions: [] })

    const pinned: ChatRow[] = []
    const archived: ChatRow[] = []
    const groups = folders.map(group => {
        const sessions: ChatRow[] = []
        for (const base of group.sessions) {
            // Deleted: hidden for good, whether or not the engine still keeps it.
            if (input.meta[base.sessionId]?.deleted) continue
            const chat = row(base)
            if (chat.archived) archived.push(chat)
            else if (chat.pinned) pinned.push(chat)
            else sessions.push(chat)
        }
        return { ...group, sessions }
    })
    const opened = input.open.map(view => view.sessionId)
    const sorted = (rows: ChatRow[]) => orderRows(rows, input.needsYou, opened)
    return {
        pinned: sorted(pinned),
        groups: orderGroups(
            groups.map(g => ({ ...g, sessions: sorted(g.sessions) })),
            input.needsYou,
            input.current
        ),
        archived,
    }
}

const matches = (rows: ChatRow[], q: string, text: ReadonlySet<string>) =>
    rows.filter(
        r =>
            r.title.toLowerCase().includes(q) ||
            text.has(r.sessionId) ||
            r.children?.some(c => c.title.toLowerCase().includes(q) || text.has(c.sessionId))
    )

/**
 * Keeps the chats whose title contains the query, or whose id is in `text` (the chats whose
 * messages matched), and the folders that still have any.
 */
export function filterSidebar(
    model: SidebarModel,
    query: string,
    text: ReadonlySet<string> = new Set()
): SidebarModel {
    const q = query.trim().toLowerCase()
    if (!q) return model
    return {
        pinned: matches(model.pinned, q, text),
        archived: matches(model.archived, q, text),
        groups: model.groups
            .map(g => ({ ...g, sessions: matches(g.sessions, q, text) }))
            .filter(g => g.sessions.length > 0),
    }
}
