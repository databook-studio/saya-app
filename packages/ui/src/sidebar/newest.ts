import type { ChatRow, SidebarModel } from '../state/sidebar-model'

/** Rows drawn at first, and added each time older chats are asked for. */
export const SHOWN_STEP = 50

/**
 * The folders with only the newest of their rows, so a long history stays quick to draw.
 * `rank` is a chat's place in the engine's list, newest first; what counts is the order among
 * the rows given, so a search result is drawn however old it is. Open chats are always drawn;
 * pinned and archived ones are not trimmed.
 */
export function newestOnly(
    model: SidebarModel,
    rank: ReadonlyMap<string, number>,
    limit: number
): { model: SidebarModel; hidden: boolean } {
    const place = (row: ChatRow) => rank.get(row.sessionId) ?? -1
    const places = model.groups.flatMap(g => g.sessions.map(place)).sort((a, b) => a - b)
    // The place of the first row left out.
    const cut = places[limit] ?? Infinity
    let hidden = false
    const groups = model.groups.flatMap(group => {
        const sessions = group.sessions.filter(row => row.isOpen || place(row) < cut)
        if (sessions.length === group.sessions.length) return [group]
        hidden = true
        return sessions.length ? [{ ...group, sessions }] : []
    })
    return { model: { ...model, groups }, hidden }
}
