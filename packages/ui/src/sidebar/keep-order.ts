import type { SidebarModel } from '../state/sidebar-model'

type Row = { sessionId: string }

/** `rows` in the order they had, with any new one before them. */
function as<T extends Row>(rows: T[], order: readonly string[]): T[] {
    return [...rows].sort((a, b) => order.indexOf(a.sessionId) - order.indexOf(b.sessionId))
}

/**
 * The list as it is, except that no row leaves the place it had in `before`, the list when the
 * pointer came over it: a chat that starts to wait must not take the place of the one about to
 * be clicked.
 */
export function keepOrder(model: SidebarModel, before: SidebarModel | undefined): SidebarModel {
    if (!before) return model
    const folders = before.groups.map(g => g.cwd)
    const order = [...before.pinned, ...before.groups.flatMap(g => g.sessions)].map(
        r => r.sessionId
    )
    return {
        archived: model.archived,
        pinned: as(model.pinned, order),
        groups: [...model.groups]
            .sort((a, b) => folders.indexOf(a.cwd) - folders.indexOf(b.cwd))
            .map(g => ({ ...g, sessions: as(g.sessions, order) })),
    }
}
