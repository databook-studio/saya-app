import type { SidebarModel } from '../state/sidebar-model'

/**
 * `items`, as the list now orders them, back in the places of `order`. One not seen then goes
 * below when all the seen ones come before it, as an older chat just read does, and on top when
 * it arrived among or above them.
 */
function held<T>(items: T[], order: readonly string[], idOf: (item: T) => string): T[] {
    const known = items.map(item => order.indexOf(idOf(item)))
    const last = known.reduce((found, place, at) => (place < 0 ? found : at), -1)
    const place = (at: number) =>
        known[at]! >= 0 ? known[at]! : last >= 0 && at > last ? order.length : -1
    return items
        .map((item, at) => ({ item, at }))
        .sort((a, b) => place(a.at) - place(b.at) || a.at - b.at)
        .map(({ item }) => item)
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
    const rows = (list: SidebarModel['pinned']) => held(list, order, row => row.sessionId)
    return {
        archived: model.archived,
        pinned: rows(model.pinned),
        groups: held(model.groups, folders, g => g.cwd).map(g => ({
            ...g,
            sessions: rows(g.sessions),
        })),
    }
}
