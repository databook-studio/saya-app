import type { ReadFile } from '../composer/useAttachments'
import type { SavedPrompts } from '../prompts/store'
import type { UpdatesHost } from '../updates/types'
import type { SavedDrafts } from '../state/draft-book'
import type { ShellMemory } from '../state/memory-store'
import type { ChatMetaMap } from '../state/meta-store'
import type { Persistence } from '../state/persisted'
import type { AboutHost, AppSettings, EngineHost } from '../settings'
import type { FilesHost, GitHost, PreviewHost, TerminalHost } from '../panel/host-types'
import type { ShipHost } from '../ship'
import type { ReachHost } from '../settings/ReachSettings'
import type { ProviderKeys } from '../setup/types'
import type { WorktreeHost } from '../state/worktrees'
import type { ChatFolderHost } from '../state/chat-folders'
import type { RemindersHost } from '../reminders/types'

/** The menu-bar icon's state: something needs the user, a chat runs, or nothing happens. */
export type TrayState = 'idle' | 'running' | 'needs_you'

/** What the menu-bar menu asks the shell to do. The host decides nothing else. */
export type TrayAction = 'new-chat' | 'stop-all'

/** The menu-bar (tray) icon. The host draws it and its menu; the shell says what to show. */
export interface TrayHost {
    setState(state: TrayState): void
    /** Shows or hides the icon (the user's setting). */
    setVisible(visible: boolean): void
    /** The user chose a menu item that needs the chat view; returns the unsubscribe. */
    onAction(handler: (action: TrayAction) => void): () => void
}

/** What the app that mounts the shell provides. The UI never reaches the platform itself. */
export interface ChatHost {
    /** The app's timers and reminders. Absent: there is no page for them. */
    reminders?: RemindersHost

    /** Opens an https link in the user's browser. Called only after the user confirmed it. */
    openExternal(url: string): void
    /** The app's own updates. Absent: nothing is checked and no setting is shown. */
    updates?: UpdatesHost
    /** Lets the user choose another working folder; resolves null when they cancel. */
    pickWorkspace?(): Promise<string | null>
    /** Shows a folder in the system file manager. Absent: the popover has no such row. */
    revealPath?(path: string): void
    /**
     * Chats without a folder: the shell makes, readies, copies and deletes their folders.
     * Absent: a folder is chosen before the first message.
     */
    chatFolders?: ChatFolderHost
    /** The current git branch of a folder (read-only), or null. Absent: no branch row. */
    gitBranch?(cwd: string): Promise<string | null>
    /** Instruction files that exist in a folder (for example AGENTS.md). Absent: no rows. */
    instructionFiles?(cwd: string): Promise<string[]>
    /**
     * Asks the host to grant the panes access to a folder a chat is opened in (recent folder,
     * listed chat, restore). Resolves false when refused: the chat still opens, the panes say the
     * folder is not an open workspace.
     */
    requestWorkspace?(folder: string): Promise<boolean>
    /** Keeps the app's own per-chat metadata (names, pins, archive marks). Absent: in memory only. */
    metadata?: Persistence<ChatMetaMap>
    /** Keeps recent folders and the chat last in view between launches. Absent: nothing restored. */
    memory?: Persistence<ShellMemory>
    /** Keeps unsent message text between launches. Absent: it lasts until the window closes. */
    drafts?: Persistence<SavedDrafts>
    /** Keeps the user's settings between launches. Absent: they last until the window closes. */
    settings?: Persistence<AppSettings>
    /** Keeps the person's saved prompts. Absent: there are none. */
    prompts?: Persistence<SavedPrompts>
    /** The engine's binary, output and restart, for the Settings page. Absent: no such rows. */
    engine?: EngineHost
    /** The app's own version and build, for Settings > About. Absent: only the engine's version. */
    about?: AboutHost
    /** A native notification for a chat that is not in view: its name and folder, never message or tool text. */
    notify?(note: { title: string; body: string; sessionId: string }): void
    /**
     * Saves text as a file the user names in a native save dialog; the host never takes a path
     * from the page. Resolves false when they cancel. Absent: no export items.
     */
    exportText?(suggestedName: string, text: string): Promise<boolean>
    /** The same for a table, as a CSV file. Absent: tables have no save button. */
    exportCsv?(suggestedName: string, text: string): Promise<boolean>
    /** The same for a diagram, as SVG or PNG by the name's ending. Absent: no save buttons. */
    exportPicture?(suggestedName: string, bytes: Uint8Array): Promise<boolean>
    /** Opens the system's print panel for the window, which can save a PDF. Absent: no such item. */
    printPage?(): Promise<void>
    /**
     * Holds or releases a power assertion that stops the Mac sleeping on its own. The shell calls
     * it only while a chat runs. Absent: no such setting.
     */
    keepAwake?(on: boolean): void
    /**
     * Files or folders dragged from the desktop and dropped on the window, with the drop point in
     * CSS pixels; returns the unsubscribe. Absent: only images dropped in the page are handled.
     */
    onFilesDropped?(handler: (drop: { paths: string[]; x: number; y: number }) => void): () => void
    /**
     * Which dropped absolute paths lie inside the chat's folder (as folder-relative paths). A host
     * that can read a dropped file from outside returns its name, size and first bytes in `files`;
     * `outside` counts what was not taken. The host decides; the page never judges a path.
     * Absent: drops are ignored.
     */
    resolveDropped?(
        cwd: string,
        paths: string[],
        /**
         * The documents that can be attached, by how their names end, and the largest one: such a
         * file is then returned whole, as `data`. The host knows the kinds itself; this picks some.
         */
        documents?: { maxBytes: number; endings: string[] }
    ): Promise<{ inside: string[]; outside: number; files?: ReadFile[] }>
    /** Sets the app's badge to the number of chats that need the user. */
    setBadge?(count: number): void
    /** The user opened a notification; returns the unsubscribe. */
    onNotificationOpen?(handler: (sessionId: string) => void): () => void
    /** Files of a folder matching a query, as folder-relative paths. Absent: no @ file list. */
    searchFiles?(cwd: string, query: string, limit: number): Promise<string[]>
    /** Opens an absolute file path with the system default app. Absent: no such action. */
    openInEditor?(path: string): void
    /** Opens a file the engine keeps outside the folder (`MEMORY.md`, your own skills). */
    openEngineFile?(path: string, checkOnly: boolean): Promise<'ready' | 'opened' | 'missing'>
    /** The workspace tree and file viewer. Absent: no Files pane. */
    files?: FilesHost
    /** Real git changes against HEAD, read-only. Absent: Changes shows only this chat's edits. */
    git?: GitHost
    /** Push the branch, open a pull request, read its status. Absent: no buttons, no chip. */
    ship?: ShipHost
    /** An isolated git worktree per chat. Absent: no worktree items. */
    worktrees?: WorktreeHost
    /** User-driven terminal tabs. Absent: no Terminal pane. */
    terminal?: TerminalHost
    /** A page of a local dev server in the side panel. Absent: no Preview pane. */
    preview?: PreviewHost
    /** The menu-bar icon. Absent: no icon and no setting for it. */
    tray?: TrayHost
    /** "Open from anywhere" and "Open at login". Absent: neither setting is shown. */
    reach?: ReachHost
    /**
     * Stores and removes provider keys in the system key store. The page hands a key over once
     * and keeps no copy. Absent: no setup flow and no Providers page.
     */
    providerKeys?: ProviderKeys
    /** A native file chooser for an MCP server's program. Absent: the path is typed. */
    pickProgram?(): Promise<string | null>
    /** A line at the foot of the sidebar, such as "Relaunch to update". */
    banner?: { label: string; onAction(): void }
}
