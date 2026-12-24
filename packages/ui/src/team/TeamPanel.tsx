import { useCallback, useMemo, useState } from 'react'
import type { ChildSession } from '../state/children'
import { elapsedOf } from '../state/team'
import { unreadFor, type TeamTalk } from '../state/team-talk'
import { MessageTimeline } from './MessageTimeline'
import { WorkerCard, type WorkerActions } from './WorkerCard'

type Props = {
    id: string
    workers: readonly ChildSession[]
    now: number
    onOpen: (workerId: string) => void
    actions?: WorkerActions | undefined
    /** What the team said (version 2). */
    talk?: TeamTalk | undefined
    onSeen?: (() => void) | undefined
}

type Tab = 'workers' | 'messages'

/** The cards of a chat's workers and, on a version 2 engine, the timeline of their messages. */
export function TeamPanel({ id, workers, now, onOpen, actions, talk, onSeen }: Props) {
    const [tab, setTab] = useState<Tab>('workers')
    const names = useMemo(
        () => new Map(workers.map(w => [w.id, w.label || w.title] as const)),
        [workers]
    )
    const seen = useCallback(() => onSeen?.(), [onSeen])
    const unread = workers.reduce((n, w) => n + unreadFor(talk, w.id), 0)
    const tabButton = (value: Tab, label: string, extra?: string) => (
        <button
            type="button"
            role="tab"
            id={`${id}-${value}-tab`}
            aria-selected={tab === value}
            aria-controls={`${id}-${value}`}
            tabIndex={tab === value ? 0 : -1}
            className="saya-team-tab"
            onClick={() => setTab(value)}
            onKeyDown={e => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                    e.preventDefault()
                    setTab(value === 'workers' ? 'messages' : 'workers')
                    ;(
                        e.currentTarget.parentElement?.querySelector(
                            '[role=tab]:not([aria-selected=true])'
                        ) as HTMLElement | null
                    )?.focus()
                }
            }}
        >
            {label}
            {extra && <span className="saya-team-badge">{extra}</span>}
        </button>
    )
    return (
        <section id={id} className="saya-team-panel" aria-label="Team">
            {actions && (
                <div role="tablist" aria-label="Team views" className="saya-team-tabs">
                    {tabButton('workers', 'Workers')}
                    {tabButton('messages', 'Messages', unread > 0 ? `${unread} unread` : undefined)}
                </div>
            )}
            {actions && tab === 'messages' ? (
                <div role="tabpanel" id={`${id}-messages`} aria-labelledby={`${id}-messages-tab`}>
                    <MessageTimeline talk={talk} names={names} onSeen={seen} />
                </div>
            ) : (
                <div
                    role={actions ? 'tabpanel' : undefined}
                    id={`${id}-workers`}
                    aria-labelledby={actions ? `${id}-workers-tab` : undefined}
                >
                    <ul className="saya-team-list">
                        {workers.map(worker => (
                            <WorkerCard
                                key={worker.id}
                                worker={worker}
                                elapsed={elapsedOf(worker, now)}
                                unread={unreadFor(talk, worker.id)}
                                onOpen={onOpen}
                                actions={actions}
                            />
                        ))}
                    </ul>
                </div>
            )}
        </section>
    )
}
