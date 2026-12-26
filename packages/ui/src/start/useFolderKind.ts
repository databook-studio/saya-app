import { useEffect, useState } from 'react'
import type { ChatHost } from '../components/types'
import { isChatFolder } from '../utils/format'
import { folderKind, type FolderKind } from './suggestions'

type Open = { folder: string; kind: FolderKind; git: boolean }

/**
 * What the open folder holds, read once from its top-level listing and its git branch.
 * Undefined until read, so no suggestion is shown only to be swapped for another.
 */
export function useFolderKind(host: ChatHost | undefined, folder: string) {
    const [open, setOpen] = useState<Open>()
    const plain = !folder || isChatFolder(folder)
    useEffect(() => {
        if (plain) return
        let live = true
        const listed = host?.files?.list(folder, '').then(
            listing => listing.entries,
            () => []
        )
        const branch = host?.gitBranch?.(folder).catch(() => null)
        void Promise.all([listed ?? [], branch ?? null]).then(([entries, name]) => {
            if (live) setOpen({ folder, kind: folderKind(entries), git: !!name })
        })
        return () => {
            live = false
        }
    }, [host, folder, plain])
    if (plain) return { kind: 'none' as const, git: false }
    return open?.folder === folder ? open : undefined
}
