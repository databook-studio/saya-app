import { createContext, useContext } from 'react'

/** Opens the problem report. Absent: nothing offers it. */
export const ReportContext = createContext<(() => void) | undefined>(undefined)

/** The button beside an error that ends a chat, and on Settings, About. */
export function ReportButton() {
    const open = useContext(ReportContext)
    if (!open) return null
    return (
        <button type="button" className="saya-btn" data-variant="ghost" onClick={open}>
            Report a problem
        </button>
    )
}
