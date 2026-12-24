import { createContext } from 'react'

export interface DocumentsValue {
    /** The names of the PDFs sent with a recorded message of the chat in view. */
    lost(messageId: string): readonly string[]
    /** Adds picked files to the message box. Absent: the engine takes no documents. */
    attach?: (files: File[]) => void
}

export const DocumentsContext = createContext<DocumentsValue | undefined>(undefined)
