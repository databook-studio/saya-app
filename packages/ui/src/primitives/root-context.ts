import { createContext, useContext } from 'react'

/** The shell's root element: menus, popovers and dialogs mount inside it so tokens apply. */
export const RootContext = createContext<HTMLElement | null>(null)

export const useRoot = (): HTMLElement | undefined => useContext(RootContext) ?? undefined
