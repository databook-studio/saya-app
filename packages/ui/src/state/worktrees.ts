import { plainError } from './plain-error'
import { baseName } from '../utils/format'

/** What a copy holds that exists nowhere else. */
export interface CopyHolds {
    changedFiles: number
    unmergedCommits: number
    /** Up to three files Git ignores that nothing rebuilds, and how many more there are. */
    ignored?: string[]
    ignoredMore?: number
}

const counted = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** "2 files with uncommitted changes and 1 commit on no other branch"; empty when nothing. */
export function holdsText({ changedFiles, unmergedCommits }: CopyHolds): string {
    const parts = []
    if (changedFiles > 0)
        parts.push(`${counted(changedFiles, 'file', 'files')} with uncommitted changes`)
    if (unmergedCommits > 0)
        parts.push(`${counted(unmergedCommits, 'commit', 'commits')} on no other branch`)
    return parts.join(' and ')
}

/** What removing a copy takes that Git does not count as work; empty when nothing. */
export function ignoredText({ ignored = [], ignoredMore = 0 }: CopyHolds, its = 'the'): string {
    if (ignored.length === 0) return ''
    const names = ignored.join(', ') + (ignoredMore > 0 ? ` and ${ignoredMore} more` : '')
    return `Removing ${its === 'it' ? 'it' : `${its} copy`} also deletes files Git ignores in it: ${names}.`
}

/** A worktree the host made for a chat. `path` is where the chat works; `repo` is the folder it came from. */
export interface WorktreeInfo {
    path: string
    branch: string
    repo: string
}

/**
 * One isolated git worktree per chat. The host picks every name and path, keeps its own record
 * of what it created, and asks the user itself before removing anything.
 */
export interface WorktreeHost {
    /**
     * Makes a worktree from a repository folder on a new branch; rejects when it cannot. `hint`
     * is the start of the chat's first prompt: the host builds the name from a sanitised copy.
     */
    create(cwd: string, hint?: string): Promise<WorktreeInfo>
    list(): Promise<WorktreeInfo[]>
    /** Removes a worktree and its branch after the host's own confirmations; false when declined. */
    remove(path: string): Promise<boolean>
    /** Rejects when that cannot be told. Absent: the app offers no removal of its own. */
    state?(path: string): Promise<CopyHolds>
    /** Removes it only when nothing would be lost, after the host's own question. */
    removeClean?(path: string): Promise<boolean>
    reveal?(path: string): Promise<void>
}

export type WorktreeMap = ReadonlyMap<string, WorktreeInfo>

export const toWorktreeMap = (list: readonly WorktreeInfo[]): WorktreeMap =>
    new Map(list.map(info => [info.path, info]))

/** "saya/fix-login-1a2b" shown as "fix-login-1a2b". */
export const shortBranch = (branch: string): string => branch.replace(/^saya\//, '')

interface Folder<T> {
    cwd: string
    name: string
    sessions: T[]
}

/**
 * Chats that work in a worktree are listed under the repository they came from, so a folder
 * keeps all of its chats in one place. A worktree folder with no chats disappears.
 */
export function foldWorktrees<T extends { updatedAt?: string | undefined }>(
    folders: Folder<T>[],
    worktrees: WorktreeMap
): Folder<T>[] {
    if (worktrees.size === 0) return folders
    const out: Folder<T>[] = []
    for (const group of folders) {
        const info = worktrees.get(group.cwd)
        const key = info?.repo ?? group.cwd
        const home = out.find(g => g.cwd === key)
        if (home) home.sessions = [...home.sessions, ...group.sessions]
        else if (info) out.push({ cwd: key, name: baseName(key), sessions: [...group.sessions] })
        else out.push(group)
    }
    const at = (t: T) => (t.updatedAt ? Date.parse(t.updatedAt) || 0 : Number.MAX_SAFE_INTEGER)
    return out.map(g => ({ ...g, sessions: [...g.sessions].sort((a, b) => at(b) - at(a)) }))
}

/** The host rejects with `{ kind, message }` (or an Error); the message is what the user reads. */
export function hostError(error: unknown): string {
    if (typeof error === 'string') return error
    if (error instanceof Error) return plainError(error) ?? 'Something went wrong.'
    const message = (error as { message?: unknown } | null)?.message
    return typeof message === 'string' && message ? message : 'Something went wrong.'
}
