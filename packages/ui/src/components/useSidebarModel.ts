import { useMemo } from 'react'
import { buildSidebar, type SidebarModel } from '../state/sidebar-model'
import type { StoreState } from '../state/types'
import type { WorktreeMap } from '../state/worktrees'
import type { LocalStores } from './useLocalStores'

/** The sidebar's rows, and the set of chat ids it lists (for back and forward). */
export function useSidebarModel(
    state: StoreState,
    local: LocalStores,
    needsYou: ReadonlySet<string>,
    worktrees: WorktreeMap,
    recent: readonly string[]
): { model: SidebarModel; known: ReadonlySet<string> } {
    const { list, sessions, workspace, activeId, children, chatsRoot } = state
    const model = useMemo(
        () =>
            buildSidebar({
                list,
                open: Object.values(sessions),
                current: workspace,
                recent,
                worktrees,
                chatsRoot,
                meta: local.metaMap,
                needsYou,
                activeId,
                children,
            }),
        [
            list,
            sessions,
            workspace,
            activeId,
            children,
            recent,
            worktrees,
            chatsRoot,
            local.metaMap,
            needsYou,
        ]
    )
    const known = useMemo(
        () =>
            new Set(
                [
                    ...model.pinned,
                    ...model.archived,
                    ...model.groups.flatMap(g => g.sessions),
                ].flatMap(r => [r.sessionId, ...(r.children ?? []).map(c => c.sessionId)])
            ),
        [model]
    )
    return { model, known }
}
