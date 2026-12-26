import { createContext } from 'react'
import type { MessageDocument } from '../state/message-documents'

export interface DocumentsValue {
    /** The documents sent with a recorded message of the chat in view, which the engine let go. */
    lost(messageId: string): readonly MessageDocument[]
    /** Adds picked files to the message box. Absent: the engine takes no documents. */
    attach?: (files: File[]) => void
    /** What a file dialog for them offers. */
    accept?: string
}

export const DocumentsContext = createContext<DocumentsValue | undefined>(undefined)
