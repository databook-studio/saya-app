import type {
    FilesHost,
    GitHost,
    GitWriteHost,
    ShipHost,
    TerminalHost,
    WorktreeHost,
} from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

/**
 * Adapters over the workspace commands in src-tauri. The shell confines every path to a
 * folder the user chose in a native dialog; nothing here builds a path, program or argument.
 */

/** The shell's native folder chooser: records the pick as a workspace; null on cancel. */
export const pickWorkspace = (): Promise<string | null> => invoke('pick_workspace')

/**
 * Asks for access to a folder the app does not know (a restored chat, a session from another
 * folder). True when it already is a workspace or the user agrees in a native question.
 */
export const requestWorkspace = (folder: string): Promise<boolean> =>
    invoke('workspace_request', { folder })

export const files: FilesHost = {
    list: (cwd, dir) => invoke('files_list', { cwd, dir }),
    read: (cwd, path) => invoke('files_read', { cwd, path }),
}

/** Git actions: the shell runs them with fixed arguments and asks the user itself before a discard. */
const gitWrite = (): GitWriteHost => ({
    stage: (cwd, paths) => invoke('git_stage', { cwd, paths }),
    unstage: (cwd, paths) => invoke('git_unstage', { cwd, paths }),
    stageAll: cwd => invoke('git_stage_all', { cwd }),
    commit: (cwd, message) => invoke('git_commit', { cwd, message }),
    lastCommit: cwd => invoke('git_last_commit', { cwd }),
    discard: (cwd, path) => invoke('git_discard', { cwd, path }),
    newBranch: (cwd, name) => invoke('git_new_branch', { cwd, name }),
    branch: cwd => invoke('git_branch', { cwd }),
    branches: cwd => invoke('git_branches', { cwd }),
    switchBranch: (cwd, branch) => invoke('git_switch', { cwd, branch }),
})

export const git: GitHost = {
    status: cwd => invoke('git_status', { cwd }),
    diff: (cwd, path, untracked) => invoke('git_diff', { cwd, path, untracked }),
    write: gitWrite(),
    trust: {
        blocked: cwd => invoke('git_trust_blocked', { cwd }),
        grant: cwd => invoke('git_trust_grant', { cwd }),
    },
}

/** One worktree per chat. The shell names it, records it and confirms its removal. */
export const worktrees: WorktreeHost = {
    create: (cwd, hint) => invoke('worktree_create', { cwd, hint }),
    list: () => invoke('worktree_list'),
    remove: path => invoke('worktree_remove', { path }),
    state: path => invoke('worktree_state', { path }),
    removeClean: path => invoke('worktree_remove_clean', { path }),
    reveal: path => invoke('worktree_reveal', { path }),
}

const quietly = (call: Promise<unknown>) => void call.catch(() => undefined)

/**
 * Push, pull request and its status. Rust picks the remote, the branch and every flag, asks
 * the user in a native dialog first, and keeps the GitHub CLI's login to itself.
 */
export const ship: ShipHost = {
    push: cwd => invoke('git_push', { cwd }),
    createPr: (cwd, title, body) => invoke('pr_create', { cwd, title, body }),
    prStatus: cwd => invoke('pr_status', { cwd }),
    openPr: url => quietly(invoke('pr_open', { url })),
}

export const searchFiles = (cwd: string, query: string, limit: number): Promise<string[]> =>
    invoke('files_search', { cwd, query, limit })

export const gitBranch = (cwd: string): Promise<string | null> => invoke('git_branch', { cwd })

export const instructionFiles = (cwd: string): Promise<string[]> =>
    invoke('instruction_files', { cwd })

export const revealPath = (path: string): void => quietly(invoke('reveal_path', { path }))

export const openInEditor = (path: string): void => quietly(invoke('open_in_editor', { path }))

/**
 * MEMORY.md, instructions.md or a user skill's SKILL.md. The shell works out the folders and
 * refuses anything else; its reason comes back as the error.
 */
export const openEngineFile = (
    path: string,
    checkOnly: boolean
): Promise<'ready' | 'opened' | 'missing'> =>
    invoke<'ready' | 'opened' | 'missing'>('open_saya_file', { path, checkOnly }).catch(
        (error: { message?: string }) => {
            throw new Error(error?.message ?? 'It could not be opened.')
        }
    )

function subscribe<T>(event: string, handle: (payload: T) => void): () => void {
    let off: (() => void) | undefined
    let stopped = false
    void listen<T>(event, e => handle(e.payload)).then(unlisten => {
        if (stopped) unlisten()
        else off = unlisten
    })
    return () => {
        stopped = true
        off?.()
    }
}

export const terminal: TerminalHost = {
    open: (cwd, cols, rows) => invoke('pty_open', { cwd, cols, rows }),
    write: (id, data) => quietly(invoke('pty_write', { id, data })),
    resize: (id, cols, rows) => quietly(invoke('pty_resize', { id, cols, rows })),
    close: id => quietly(invoke('pty_close', { id })),
    onData: listener =>
        subscribe<{ id: string; data: string }>('pty://data', p => listener(p.id, p.data)),
    onExit: listener => subscribe<{ id: string }>('pty://exit', p => listener(p.id)),
}
