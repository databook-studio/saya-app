import { createContext } from 'react'

/** In a narrow window the page lies over the list of pages: this is the way back to it. */
export const NavBack = createContext<(() => void) | undefined>(undefined)
