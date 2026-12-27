/** What the sidebar can do to a chat. Every action is the app's or the engine's, never the sidebar's. */
export interface RowActions {
    onOpen: (sessionId: string) => void
    onRename: (sessionId: string, title: string) => void
    onPin: (sessionId: string, pinned: boolean) => void
    onArchive: (sessionId: string, archived: boolean) => void
    /** Closes the chat in the engine when it is live and archives it locally. */
    onDelete: (sessionId: string) => void
    /** Delete removes the chat from the engine too, after asking. */
    deletesForGood?: true
    /** Present when the host can save files: the row offers "Export as Markdown…". */
    onExport?: (sessionId: string) => void
    /** Prints the chat, which is also how it is saved as PDF. */
    onPrint?: (sessionId: string) => void
    /** Present when the host can remove worktrees; the row offers it for worktree chats only. */
    onRemoveWorktree?: (sessionId: string) => void
    /** Present where chats are deleted for good. */
    onDeleteArchived?: () => void
}

/** What the sidebar needs to offer "New chat in a worktree". Absent: no such items. */
export interface WorktreeActions {
    /** Whether the folder is a git repository (worktrees need one). */
    isRepo: (cwd: string) => boolean
    onNew: (cwd: string) => void
}
