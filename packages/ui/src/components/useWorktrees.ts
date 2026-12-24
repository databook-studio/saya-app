import { useCallback, useEffect, useMemo, useState } from 'react'
import { toWorktreeMap, type WorktreeInfo, type WorktreeMap } from '../state/worktrees'
import type { ChatHost } from './types'

/** The worktrees the host made, by folder, read on mount and again on `refresh`. */
export function useWorktrees(host: ChatHost): { map: WorktreeMap; refresh: () => Promise<void> } {
    const source = host.worktrees
    const [list, setList] = useState<readonly WorktreeInfo[]>([])
    const refresh = useCallback(async () => {
        if (!source) return
        setList(await source.list().catch(() => []))
    }, [source])
    useEffect(() => {
        let live = true
        void source?.list().then(
            found => live && setList(found),
            () => undefined
        )
        return () => {
            live = false
        }
    }, [source])
    return { map: useMemo(() => toWorktreeMap(list), [list]), refresh }
}
