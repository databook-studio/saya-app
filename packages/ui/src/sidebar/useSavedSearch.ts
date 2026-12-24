import type { SearchHit, SearchResult } from '@saya/acp-client'
import { useEffect, useState } from 'react'

/** Waits this long after the last key before asking the engine. */
export const SEARCH_DELAY_MS = 250

/** The engine's search over saved chats and what opening one of its hits does. */
export interface SavedChats {
    search(query: string): Promise<SearchResult>
    open(hit: SearchHit, query: string): void
}

export interface SavedMatches {
    query: string
    hits: ReadonlyMap<string, SearchHit>
    truncated: boolean
}

const NONE: SavedMatches = { query: '', hits: new Map(), truncated: false }

/** The saved chats holding what is typed. Only the newest query's answer is ever shown. */
export function useSavedSearch(typed: string, saved: SavedChats | undefined): SavedMatches {
    const query = typed.trim()
    const search = saved?.search
    const [found, setFound] = useState<SavedMatches>(NONE)

    useEffect(() => {
        if (!search || query.length < 2) return
        let live = true
        const timer = setTimeout(() => {
            search(query).then(
                result => {
                    if (!live || result.cancelled) return
                    const hits = new Map(result.hits.map(h => [h.sessionId, h]))
                    setFound({ query, hits, truncated: result.truncated })
                },
                // The local matches still stand; the failure shows nothing more.
                () => undefined
            )
        }, SEARCH_DELAY_MS)
        return () => {
            live = false
            clearTimeout(timer)
        }
    }, [search, query])

    return found.query === query ? found : NONE
}
