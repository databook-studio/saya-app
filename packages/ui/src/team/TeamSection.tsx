import { Users } from 'lucide-react'
import { useCallback, useEffect, useId, useMemo, useState } from 'react'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'
import { workersOf } from '../state/team'
import { TeamPanel } from './TeamPanel'
import { useNow } from './useNow'
import type { WorkerActions } from './WorkerCard'

type Props = {
    store: SayaStore
    state: StoreState
    session: SessionView | undefined
}

/**
 * The "Team (n)" button under a chat's title and the panel it opens: one card per background
 * worker. Nothing shows unless the engine advertised a team and the chat has a worker.
 */
export function TeamSection({ store, state, session }: Props) {
    const team = state.features.team
    const sessionId = session && !session.readOnly ? session.sessionId : undefined
    const version = team?.version ?? 0
    const [open, setOpen] = useState(false)
    const panelId = useId()
    const workers = useMemo(
        () => (sessionId && team ? workersOf(state.children, sessionId) : []),
        [state.children, sessionId, team]
    )
    const running = open && workers.some(w => w.status === 'running')
    const now = useNow(running)
    useEffect(() => {
        if (sessionId && version >= 2) void store.refreshTeam(sessionId)
    }, [store, sessionId, version, open])

    const actions = useMemo<WorkerActions | undefined>(
        () =>
            sessionId && team && version >= 2
                ? {
                      maxBytes: team.maxMessageBytes,
                      send: (workerId, text) => store.teamSend(sessionId, workerId, text),
                      control: (workerId, action) => store.teamControl(sessionId, workerId, action),
                      review: (workerId, signal) => store.teamReview(sessionId, workerId, signal),
                      apply: workerId => store.teamApply(sessionId, workerId),
                  }
                : undefined,
        [store, sessionId, team, version]
    )
    const onSeen = useCallback(() => {
        if (sessionId) store.markTeamSeen(sessionId)
    }, [store, sessionId])
    if (!sessionId || !team || workers.length === 0) return null

    const waiting = workers.filter(w => w.status === 'waiting_approval').length
    const label = `Team (${workers.length})`
    return (
        <div className="saya-team">
            <button
                type="button"
                className="saya-btn"
                data-variant="ghost"
                aria-expanded={open}
                aria-controls={open ? panelId : undefined}
                aria-label={waiting > 0 ? `${label}, ${waiting} waiting for approval` : undefined}
                onClick={() => setOpen(o => !o)}
            >
                <Users size={14} aria-hidden="true" />
                {label}
                {waiting > 0 && (
                    <span className="saya-team-badge" aria-hidden="true">
                        {`${waiting} waiting`}
                    </span>
                )}
            </button>
            {open && (
                <TeamPanel
                    id={panelId}
                    workers={workers}
                    now={now}
                    onOpen={id => void store.openSession(id)}
                    actions={actions}
                    talk={state.talk[sessionId]}
                    onSeen={onSeen}
                />
            )}
        </div>
    )
}
