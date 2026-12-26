import { useEffect, useState } from 'react'
import type { GitHost } from '../panel/host-types'
import { hostError } from '../state/worktrees'

/**
 * True only when the host says this folder is in no Git repository. A repository with no commits
 * is one, and anything else the host cannot do hides nothing. Asked again as `turn` changes,
 * since the agent may have made one.
 */
export function useNoGit(git: GitHost | undefined, cwd: string, turn: string): boolean {
    const [found, setFound] = useState<{ cwd: string; none: boolean }>()
    useEffect(() => {
        if (!git || !cwd) return
        let live = true
        const tell = (none: boolean) => live && setFound({ cwd, none })
        // Through a promise, so that a host that throws or answers nothing is one that cannot say.
        void Promise.resolve()
            .then(() => git.status(cwd))
            .then(
                () => tell(false),
                error => tell(hostError(error).includes('not a git repository'))
            )
        return () => {
            live = false
        }
    }, [git, cwd, turn])
    return found?.cwd === cwd && found.none
}
