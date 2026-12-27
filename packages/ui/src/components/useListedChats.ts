import { useEffect, useMemo } from 'react'
import type { OlderChats } from '../sidebar/useOlderChats'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import type { LocalStores } from './useLocalStores'

/**
 * Older chats for the sidebar. A pinned chat is read even when it is pages back, so that it
 * keeps its place under Pinned.
 */
export function useListedChats(
    store: SayaStore,
    state: StoreState,
    local: LocalStores
): OlderChats {
    const { list } = state
    const { metaMap, loaded } = local
    const listed = useMemo(
        () => new Set(list.status === 'ready' ? list.items.map(item => item.sessionId) : []),
        [list]
    )
    const unread = list.status === 'ready' && list.nextCursor !== undefined
    const pinned = Object.keys(metaMap).filter(id => metaMap[id]!.pinned && !metaMap[id]!.deleted)
    const missing = pinned.filter(id => !listed.has(id)).join('\n')

    useEffect(() => {
        if (loaded && unread && missing) void store.loadEveryChat()
    }, [store, loaded, unread, missing])

    const archivedElsewhere = Object.keys(metaMap).some(
        id => metaMap[id]!.archived && !metaMap[id]!.deleted && !listed.has(id)
    )
    return useMemo(
        () => ({
            load: () => store.loadOlder(),
            loadAll: () => store.loadEveryChat(),
            archivedElsewhere,
        }),
        [store, archivedElsewhere]
    )
}
