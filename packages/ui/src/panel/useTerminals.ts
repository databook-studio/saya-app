import { useEffect, useMemo } from 'react'
import type { TerminalHost } from './host-types'
import { TerminalSessions } from './terminal-sessions'

/** The panel's terminal tabs; they end (and their shells are killed) when the panel unmounts. */
export function useTerminals(host: TerminalHost | undefined): TerminalSessions | undefined {
    const sessions = useMemo(() => (host ? new TerminalSessions(host) : undefined), [host])
    useEffect(() => {
        sessions?.start()
        return () => sessions?.stop()
    }, [sessions])
    return sessions
}
