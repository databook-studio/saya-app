import type { GrantRemoval, GrantsList, Instructions, SessionDetails } from '@saya/acp-client'
import type { CopiesApi } from './CopiesGroup'
import type { FileHost } from '../pages/FileActions'

export interface InstructionsApi {
    /** One per engine client: unsaved text is kept under it. */
    key: object
    get(): Promise<Instructions>
    set(text: string, expectedDigest: string): Promise<Instructions>
}

/** What the per-chat settings pages do to the chat in view. Each member exists only when offered. */
export interface ChatPages {
    /** The chat the pages are about; absent when none is open or it is a helper's record. */
    sessionId: string | undefined
    /** The folder's short name, for headings. */
    folder: string
    /** The chat has no folder of the user's: nothing here is about a project. */
    noFolder?: boolean
    /** The chat's folder in full; empty without a chat. */
    cwd?: string
    /** How the pages open the files they name. */
    files?: FileHost
    /** Your standing instructions; not tied to a chat. */
    /** Whether the running engine was asked for written titles. */
    requestsTitles?: boolean
    instructions?: InstructionsApi
    /** Copies of projects that no chat uses any more. */
    copies?: CopiesApi
    /** What the engine last said the chat loaded; absent until it has. */
    details: SessionDetails | undefined
    mcp?: { setEnabled(name: string, enabled: boolean): Promise<void> }
    grants?: {
        list(): Promise<GrantsList>
        remove(id: string): Promise<GrantRemoval>
    }
    memory?: {
        forget(id: string): Promise<void>
        /** Absent on an engine that cannot add a line. False: it was already there. */
        add?(text: string, everywhere: boolean): Promise<boolean>
    }
}
