import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { ChatHost } from '../components/types'
import type { StoreState } from '../state/types'
import { hostError } from '../state/worktrees'
import { printReady } from './print-ready'
import { PrintView } from './PrintView'

/**
 * Keeps the printed copy of one chat and asks the host to print it. The copy stays until another
 * chat comes into view: the system's print panel draws from it after the call has returned.
 */
export function usePrintChat(
    host: ChatHost,
    state: StoreState,
    onError: (message: string) => void
): { print: (id: string, title: string) => void; view: ReactNode } {
    const [asked, setAsked] = useState<{ id: string; title: string; in?: string }>()
    const active = state.activeId
    const print = useCallback(
        (id: string, title: string) => setAsked({ id, title, in: active }),
        [active]
    )
    useEffect(() => {
        if (!asked) return
        void printReady()
            .then(() => host.printPage?.())
            .catch(error => onError(hostError(error)))
    }, [asked, host, onError])
    const session = asked && asked.in === active ? state.sessions[asked.id] : undefined
    return { print, view: session && <PrintView title={asked!.title} session={session} /> }
}
