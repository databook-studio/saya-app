import { useCallback, useState, type ReactNode } from 'react'
import type { ChatHost } from '../components/types'
import type { StoreState } from '../state/types'
import { ReportDialog } from './ReportDialog'

/** The shell's side of the problem report: how to open it, and the dialog. */
export function useReport(
    host: ChatHost,
    state: StoreState
): { open: () => void; view: ReactNode } {
    const [shown, setShown] = useState(false)
    const open = useCallback(() => setShown(true), [])
    const view = shown && (
        <ReportDialog
            about={host.about}
            engine={state.engine}
            lastError={state.lastError}
            openExternal={url => host.openExternal(url)}
            onClose={() => setShown(false)}
        />
    )
    return { open, view }
}
