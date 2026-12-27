import { useEffect, useState } from 'react'
import { isChatFolder } from '../utils/format'
import type { ChatHost } from './types'

/**
 * Which of these folders are git repositories, asked of the host once per folder. Empty when the
 * host cannot make worktrees, so the worktree items stay hidden there. A chat without a folder
 * is never one, whatever lies above.
 */
export function useGitRepos(host: ChatHost, folders: readonly string[]): ReadonlySet<string> {
    const [repos, setRepos] = useState<ReadonlySet<string>>(new Set())
    const wanted =
        host.worktrees && host.gitBranch ? folders.filter(f => !isChatFolder(f)).join('\0') : ''
    useEffect(() => {
        const list = wanted ? wanted.split('\0') : []
        let live = true
        void Promise.all(
            list.map(async folder => {
                const branch = await host.gitBranch?.(folder).catch(() => null)
                return branch ? folder : undefined
            })
        ).then(found => {
            if (live) setRepos(new Set(found.filter((f): f is string => f !== undefined)))
        })
        return () => {
            live = false
        }
    }, [host, wanted])
    return repos
}
