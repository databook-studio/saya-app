import { isChatFolder, setChatsRoot } from '../utils/format'
import type { ChatFolderHost } from './chat-folders'
import { StoreCore } from './store-core'
import { hostError } from './worktrees'

/** The folders of chats without one: made on the first send, readied before they are used. */
export class StoreFolders extends StoreCore {
    private folders: ChatFolderHost | undefined
    private rooted: Promise<void> = Promise.resolve()
    /** Made for a chat that then did not open: the next try uses it. */
    private spare: string | undefined

    /** Turns chats without a folder on, where the shell has them. */
    setChatFolders(host: ChatFolderHost | undefined): void {
        if (this.folders === host) return
        this.folders = host
        if (!host) return
        this.rooted = host.root().then(
            root => {
                setChatsRoot(root)
                this.patch({ chatsRoot: root })
            },
            // The shell cannot keep them: a folder has to be chosen, as before.
            () => this.patch({ chatsRoot: '' })
        )
    }

    /** Where a new chat opens: the folder chosen, else its own. Null (with a notice) on failure. */
    protected async newChatFolder(): Promise<string | null> {
        const { workspace } = this.snapshot
        if (workspace || !this.folders) return workspace
        await this.rooted
        try {
            this.spare ??= await this.folders.create()
            return this.spare
        } catch (error) {
            this.patch({ notice: hostError(error) })
            return null
        }
    }

    protected folderTaken(cwd: string): void {
        if (this.spare === cwd) this.spare = undefined
    }

    /** False when the chat's files are gone, so it can only be read. */
    protected async readyFolder(cwd: string): Promise<boolean> {
        if (!this.folders) return true
        await this.rooted
        if (!isChatFolder(cwd)) return true
        try {
            if (!(await this.folders.open(cwd))) return true
        } catch {
            // Not a folder the shell knows; the engine says what it can about it.
            return true
        }
        this.patch({ gone: { ...this.snapshot.gone, [cwd]: true } })
        return false
    }

    /** A short word on something that was done, above the composer. */
    showNote(text: string | undefined): void {
        this.patch({ note: text })
    }
}
