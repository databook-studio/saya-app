import type { ChatRow, FolderGroup } from './sidebar-model'

type Waiting = ReadonlySet<string>

/** What waits for an answer, then what runs or is too new to be listed, then by last activity. */
function key(row: ChatRow, waiting: Waiting): [number, number] {
    const waits = waiting.has(row.sessionId) || row.children?.some(c => waiting.has(c.sessionId))
    const busy = row.status === 'running' || !row.updatedAt
    const at = row.updatedAt ? Date.parse(row.updatedAt) || 0 : Number.MAX_SAFE_INTEGER
    return [waits ? 2 : busy ? 1 : 0, at]
}

const compare = (a: [number, number], b: [number, number]) => b[0] - a[0] || b[1] - a[1]

/** Chats in the order to show them. `opened` lists open chats, the first opened first. */
export function orderRows(rows: ChatRow[], waiting: Waiting, opened: readonly string[]): ChatRow[] {
    return [...rows].sort(
        (a, b) =>
            compare(key(a, waiting), key(b, waiting)) ||
            opened.indexOf(b.sessionId) - opened.indexOf(a.sessionId)
    )
}

/** Folders by their first chat, the current one kept on top and empty ones at the end. */
export function orderGroups(groups: FolderGroup[], waiting: Waiting, current: string) {
    const top = (g: FolderGroup): [number, number] =>
        g.sessions[0] ? key(g.sessions[0], waiting) : [-1, 0]
    return [...groups].sort((a, b) =>
        a.cwd === current ? -1 : b.cwd === current ? 1 : compare(top(a), top(b))
    )
}
