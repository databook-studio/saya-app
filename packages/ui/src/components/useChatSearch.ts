import { useCallback, useMemo } from 'react'
import type { SavedChats } from '../sidebar/useSavedSearch'
import { transcriptMatches } from '../state/chat-search'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'

/**
 * The chats open in this app, a search over their cached messages for the sidebar, and, where
 * the engine offers it, its search over every saved chat.
 */
export function useChatSearch(
    store: SayaStore,
    state: StoreState,
    findIn: (query: string) => void
): {
    openChats: SessionView[]
    searchText: (query: string) => ReadonlySet<string>
    saved: SavedChats | undefined
} {
    const openChats = useMemo(() => Object.values(state.sessions), [state.sessions])
    const searchText = useCallback(
        (query: string) => transcriptMatches(openChats, query),
        [openChats]
    )
    const offered = state.features.search === true
    const saved = useMemo<SavedChats | undefined>(
        () =>
            offered
                ? {
                      search: query => store.client.saya.searchSessions(query),
                      // The chat is read first, so the words are there to be found.
                      open: (hit, query) =>
                          void store
                              .openSession(hit.sessionId, true, hit.cwd)
                              .then(() => findIn(query)),
                  }
                : undefined,
        [offered, store, findIn]
    )
    return { openChats, searchText, saved }
}
