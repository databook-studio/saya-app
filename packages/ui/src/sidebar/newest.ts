import type { SidebarModel } from '../state/sidebar-model'

/** Rows drawn at first, and added each time older chats are asked for. */
export const SHOWN_STEP = 50

/**
 * The folders with only their newest rows, so a long history stays quick to draw. `rank` is a
 * chat's place in the engine's list, newest first. Open chats are always drawn; pinned and
 * archived ones are not trimmed.
 */
export function newestOnly(
    model: SidebarModel,
    rank: ReadonlyMap<string, number>,
    limit: number
): { model: SidebarModel; hidden: boolean } {
    let hidden = false
    const groups = model.groups.flatMap(group => {
        const sessions = group.sessions.filter(
            row => row.isOpen || (rank.get(row.sessionId) ?? 0) < limit
        )
        if (sessions.length === group.sessions.length) return [group]
        hidden = true
        return sessions.length ? [{ ...group, sessions }] : []
    })
    return { model: { ...model, groups }, hidden }
}
