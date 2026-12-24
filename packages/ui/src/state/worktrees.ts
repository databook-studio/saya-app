import { plainError } from './plain-error'
import { baseName } from '../utils/format'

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
