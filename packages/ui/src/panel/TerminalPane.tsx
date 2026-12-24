import { Plus, X } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { IconButton } from '../primitives'
import type { TerminalHost } from './host-types'
import type { TerminalSessions } from './terminal-sessions'
import { XtermView } from './XtermView'

type Props = {
    host: TerminalHost
    sessions: TerminalSessions
    folder: string
    /** The pane is not the one showing; keep the shells and views alive. */
    hidden: boolean
}

/** Terminal tabs in the chat's folder. Keystrokes go to a PTY the app opened; nothing else. */
export function TerminalPane({ host, sessions, folder, hidden }: Props) {
    const tabs = useSyncExternalStore(sessions.subscribe, sessions.snapshot)
    const [active, setActive] = useState<string | null>(null)
    const [error, setError] = useState<string | null>(null)
    const current = tabs.find(t => t.id === active) ?? tabs.at(-1)
    useEffect(() => {
        if (!hidden)
            sessions.ensure(folder).catch(() => setError('Could not open a terminal here.'))
    }, [hidden, sessions, folder])
    const add = () => {
        setError(null)
        sessions.open(folder).then(setActive, () => setError('Could not open a terminal here.'))
    }
    return (
        <div className="saya-terminal" hidden={hidden}>
            <div className="saya-term-tabs" role="tablist" aria-label="Terminals">
                {tabs.map(tab => (
                    <span
                        key={tab.id}
                        className="saya-term-tab"
                        data-active={tab.id === current?.id}
                    >
                        <button
                            type="button"
                            role="tab"
                            aria-selected={tab.id === current?.id}
                            onClick={() => setActive(tab.id)}
                        >
                            {tab.exited ? `${tab.label} (exited)` : tab.label}
                        </button>
                        <IconButton
                            label={`Close terminal ${tab.label}`}
                            icon={X}
                            size={12}
                            onClick={() => sessions.close(tab.id)}
                        />
                    </span>
                ))}
                <IconButton label="New terminal" icon={Plus} size={14} onClick={add} />
            </div>
            {error && <p className="saya-empty">{error}</p>}
            {tabs.length === 0 && !error && (
                <p className="saya-empty">Open a terminal with the plus button.</p>
            )}
            {tabs.map(tab => (
                <XtermView
                    key={tab.id}
                    id={tab.id}
                    host={host}
                    sessions={sessions}
                    hidden={hidden || tab.id !== current?.id}
                />
            ))}
        </div>
    )
}
