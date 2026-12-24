import { useCallback, useEffect, useState } from 'react'
import type { GitWriteHost } from '../panel/host-types'
import { hostError } from '../state/worktrees'

/**
 * The folder's current branch and, once asked for, its local branches. `current` is null outside
 * a Git folder (or when the host cannot say) and undefined until the first answer.
 */
export function useBranch(
    write: GitWriteHost | undefined,
    cwd: string,
    onNotice: (text: string) => void
) {
    const [known, setKnown] = useState<{ cwd: string; branch: string | null }>()
    const setCurrent = useCallback((branch: string | null) => setKnown({ cwd, branch }), [cwd])
    // An answer for another folder is not an answer for this one.
    const current = known?.cwd === cwd ? known.branch : undefined
    const [branches, setBranches] = useState<string[]>([])
    useEffect(() => {
        let live = true
        void write?.branch(cwd).then(
            found => live && setCurrent(found),
            () => live && setCurrent(null)
        )
        return () => {
            live = false
        }
    }, [write, cwd, setCurrent])
    const load = useCallback(async () => {
        if (!write) return
        const [now, list] = await Promise.all([
            write.branch(cwd).catch(() => null),
            write.branches(cwd).catch(() => [] as string[]),
        ])
        setCurrent(now)
        setBranches(list)
    }, [write, cwd, setCurrent])
    /** Runs a host change; a refusal is shown as a notice and leaves the branch as it was. */
    const change = useCallback(
        async (run: (host: GitWriteHost) => Promise<string>) => {
            if (!write) return
            try {
                setCurrent(await run(write))
            } catch (error) {
                onNotice(hostError(error))
            }
        },
        [write, onNotice, setCurrent]
    )
    return { current, branches, load, change }
}
