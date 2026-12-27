import { createContext } from 'react'

/** Saves a file the user names in a native dialog; absent: the host cannot. */
export const SaveTable = createContext<
    ((suggestedName: string, text: string) => Promise<boolean>) | undefined
>(undefined)
