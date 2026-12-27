import { createContext } from 'react'
import type { SavedPrompt } from './model'

export interface PromptsValue {
    prompts: readonly SavedPrompt[]
    /** Opens the form to save this text as a prompt. */
    save: (text: string) => void
    /** Opens the list, to insert one. */
    open: () => void
}

/** Absent: the host keeps no saved prompts, and nothing about them is shown. */
export const PromptsContext = createContext<PromptsValue | undefined>(undefined)
