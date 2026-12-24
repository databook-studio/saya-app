import { createContext } from 'react'
import type { Remembered } from '../state/tool-labels'

/** Forgets a remembered line; false when it is no longer in the file. Absent: not offered. */
export const ForgetContext = createContext<((entry: Remembered) => Promise<boolean>) | undefined>(
    undefined
)
