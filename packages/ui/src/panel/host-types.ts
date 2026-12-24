/** What the side panes need from the host. Every member is optional on `ChatHost`; an absent
 * one hides its pane. Paths are workspace-relative unless stated; the host enforces that they
 * stay inside the folder the chat works in. */

export interface FileEntry {
    name: string
    dir: boolean
}

export interface FileListing {
    entries: FileEntry[]
    /** More entries existed than the host returns (500 per folder). */
    truncated: boolean
}

export type FileContent =
    | { kind: 'text'; text: string; size: number }
    | { kind: 'binary'; size: number }
    | { kind: 'too_large'; size: number }

export interface FilesHost {
    /** One folder level, folders first. `dir` is '' for the workspace itself. */
    list(cwd: string, dir: string): Promise<FileListing>
    /** A text file up to 1 MiB; binary or larger files come back as such, without content. */
    read(cwd: string, path: string): Promise<FileContent>
}

export interface GitChange {
    path: string
    /** M modified, A added, D deleted, U untracked, T type change, C conflict. */
    status: string
    added: number | null
    removed: number | null
    /** Part of the change is in the index. Absent on hosts that cannot stage. */
    staged?: boolean
    /** Part of the change is still only in the working tree. */
    unstaged?: boolean
}

export interface GitCommit {
    sha: string
    subject: string
}

/**
 * Git actions for the Changes pane. The host runs them with fixed arguments, keeps them inside
 * the folder, never pushes, and shows its own confirmation for `discard`. Absent: the pane is
 * read-only.
 */
export interface GitWriteHost {
    stage(cwd: string, paths: string[]): Promise<void>
    unstage(cwd: string, paths: string[]): Promise<void>
    stageAll(cwd: string): Promise<void>
    /** Commits what is staged; hooks are not run. Rejects with git's own message on failure. */
    commit(cwd: string, message: string): Promise<GitCommit>
    lastCommit(cwd: string): Promise<GitCommit | null>
    /** Restores one tracked file to HEAD after the host asked the user; false when declined. */
    discard(cwd: string, path: string): Promise<boolean>
    /** Creates and switches to a branch the host validated; resolves its name. */
    newBranch(cwd: string, name: string): Promise<string>
    branch(cwd: string): Promise<string | null>
    /** The local branch names, newest first. */
    branches(cwd: string): Promise<string[]>
    /**
     * Switches to an existing local branch. Rejects with a sentence when the folder has
     * uncommitted changes or the name is not a local branch. Resolves the branch name.
     */
    switchBranch(cwd: string, branch: string): Promise<string>
}

export interface GitHost {
    /** Working-tree changes against HEAD (read-only). Rejects outside a repository. */
    status(cwd: string): Promise<{ changes: GitChange[]; truncated: boolean }>
    /** One file's unified diff against HEAD; `untracked` diffs a new file against nothing. */
    diff(
        cwd: string,
        path: string,
        untracked: boolean
    ): Promise<{ text: string; truncated: boolean }>
    write?: GitWriteHost
    trust?: GitTrustHost
}

/**
 * A folder's own Git settings can name programs. The host refuses to use git in such a folder
 * until the user trusts those settings in the host's own dialog.
 */
export interface GitTrustHost {
    /** The names of the settings that keep git from being used here; empty when none do. */
    blocked(cwd: string): Promise<string[]>
    /** Asks the user in the host's dialog; false when declined. */
    grant(cwd: string): Promise<boolean>
}

/** User-driven terminal tabs. Only keystrokes and sizes go in; the host picks the program. */
export interface TerminalHost {
    open(cwd: string, cols: number, rows: number): Promise<string>
    write(id: string, data: string): void
    resize(id: string, cols: number, rows: number): void
    close(id: string): void
    onData(listener: (id: string, data: string) => void): () => void
    onExit(listener: (id: string) => void): () => void
}

/** Where the preview view sits, in CSS pixels from the window's top-left. */
export interface PreviewArea {
    x: number
    y: number
    width: number
    height: number
}

/**
 * A page of the user's own dev server, shown over the preview pane. The host paints it (a view
 * with no access to the app) and refuses any address off this computer; the page can call nothing
 * of the app. The address is passed as typed after the pane's own check.
 */
export interface PreviewHost {
    /** False when the host cannot paint a page (the playground): the pane shows a placeholder. */
    native: boolean
    /** Loads `url` (omit to keep the page) in the view over `area` and shows it. Rejects with a readable message. */
    show(url: string | undefined, area: PreviewArea): Promise<void>
    bounds(area: PreviewArea): void
    hide(): void
    /** Destroys the page. */
    close(): void
    step(action: 'back' | 'forward' | 'reload'): void
    /** Fires with the address after each page load; returns the unsubscribe. */
    onNavigated(listener: (url: string) => void): () => void
    /** Fires with the host name of a link the host refused to follow; returns the unsubscribe. */
    onBlocked(listener: (host: string) => void): () => void
}
