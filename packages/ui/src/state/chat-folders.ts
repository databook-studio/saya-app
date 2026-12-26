/**
 * Chats without a folder. The shell gives each one a folder of its own and names it; the page
 * only hands back a folder it was given.
 */
export interface ChatFolderHost {
    /** Where the shell keeps those folders. */
    root(): Promise<string>
    /** A new folder for a chat's first message. */
    create(): Promise<string>
    /** Readies a chat's folder before it is used; true when its files are gone. */
    open(folder: string): Promise<boolean>
    /** Copies the chat's files to a folder chosen in a native dialog; null when cancelled. */
    save(folder: string): Promise<SavedFiles | null>
    /** Deletes the chat's folder. When it holds files, the shell asks first. */
    remove(folder: string): Promise<'deleted' | 'kept' | 'cancelled'>
    /**
     * Asks, in the shell's own dialog, about deleting a chat whose folder holds files; `empty`
     * when it holds none, so nothing was asked. After `delete`, `remove` does not ask again.
     */
    confirmRemove?(
        folder: string,
        title: string,
        reminds: boolean
    ): Promise<'delete' | 'keep' | 'cancel' | 'empty'>
}

export interface SavedFiles {
    destination: string
    copied: number
    /** Not copied: something with that name is already there. */
    kept: number
    /** Not copied: links, other special files and anything past the shell's limits. */
    skipped: number
}

const files = (n: number) => (n === 1 ? '1 file' : `${n} files`)
const were = (n: number) => (n === 1 ? 'was' : 'were')

/** What a copy did, in a sentence or two. */
export function savedText({ destination, copied, kept, skipped }: SavedFiles): string {
    if (copied + kept + skipped === 0) return 'This chat has no files to copy yet.'
    return [
        `Copied ${files(copied)} to ${destination}.`,
        kept &&
            `${files(kept)} ${were(kept)} not copied: something with that name is already there.`,
        skipped && `${files(skipped)} could not be copied.`,
    ]
        .filter(Boolean)
        .join(' ')
}
