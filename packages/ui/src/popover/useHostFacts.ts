import { useEffect, useEffectEvent, useState } from 'react'
import type { ChatHost } from '../components/types'

export type FactsHost = Pick<ChatHost, 'revealPath' | 'gitBranch' | 'instructionFiles'>

/** Optional host answers, read once per folder while the popover is open. */
export function useHostFacts(open: boolean, folder: string, host: FactsHost) {
    const [facts, setFacts] = useState<{ folder: string; branch?: string; files: string[] }>()
    // The host object may be recreated by its owner; only opening or a new folder reads again.
    const read = useEffectEvent(() =>
        Promise.all([
            host.gitBranch?.(folder).catch(() => null),
            host.instructionFiles?.(folder).catch(() => []),
        ])
    )
    useEffect(() => {
        if (!open) return
        let live = true
        void read().then(([branch, files]) => {
            if (live) setFacts({ folder, branch: branch ?? undefined, files: files ?? [] })
        })
        return () => {
            live = false
        }
    }, [open, folder])
    return facts?.folder === folder ? facts : undefined
}
