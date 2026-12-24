import { useEffect, useState } from 'react'

export const MAX_FILE_SUGGESTIONS = 50

export type SearchFiles = (query: string, limit: number) => Promise<string[]>

/**
 * Paths for the @word being typed. Only the newest query's answer is used, a failed search
 * shows nothing, and there is no search at all while no @word is being typed.
 */
export function useFileSearch(
    search: SearchFiles | undefined,
    query: string | undefined
): string[] {
    const [found, setFound] = useState<{ query: string; paths: string[] }>()
    useEffect(() => {
        if (!search || query === undefined) return
        let current = true
        search(query, MAX_FILE_SUGGESTIONS).then(
            paths => current && setFound({ query, paths: paths.slice(0, MAX_FILE_SUGGESTIONS) }),
            () => current && setFound({ query, paths: [] })
        )
        return () => {
            current = false
        }
    }, [search, query])
    return query !== undefined && found?.query === query ? found.paths : []
}
