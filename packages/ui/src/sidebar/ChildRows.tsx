import { Ban, Check, CircleAlert, Clock, Loader2, Pause, TriangleAlert } from 'lucide-react'
import { CHILD_LABEL } from '../state/children'
import type { ChildRow } from '../state/sidebar-children'

type Props = {
    parentTitle: string
    rows: readonly ChildRow[]
    /** The engine is not ready, or cannot load recorded chats. */
    disabled: boolean
    onOpen: (sessionId: string) => void
}

const MARKS = {
    running: <Loader2 size={12} aria-hidden="true" className="saya-spin" />,
    done: <Check size={12} aria-hidden="true" />,
    failed: <TriangleAlert size={12} aria-hidden="true" />,
    cancelled: <Ban size={12} aria-hidden="true" />,
    queued: <Clock size={12} aria-hidden="true" />,
    waiting_approval: <CircleAlert size={12} aria-hidden="true" />,
    paused: <Pause size={12} aria-hidden="true" />,
} as const

/** The workers a chat started, one line each, under it. Opening one shows its record read-only. */
export function ChildRows({ parentTitle, rows, disabled, onOpen }: Props) {
    return (
        <li className="saya-session-children">
            <ul className="saya-session-list" aria-label={`Worker chats of ${parentTitle}`}>
                {rows.map(row => (
                    <li
                        key={row.sessionId}
                        className="saya-session saya-child"
                        data-active={row.active}
                        data-child-status={row.status}
                    >
                        <button
                            type="button"
                            className="saya-session-open"
                            aria-current={row.active ? 'true' : undefined}
                            disabled={disabled}
                            title={row.summary ? `${row.title}: ${row.summary}` : row.title}
                            onClick={() => onOpen(row.sessionId)}
                        >
                            <span className="saya-session-title">{row.title}</span>
                            <span
                                className="saya-status"
                                role="img"
                                aria-label={row.reason ?? CHILD_LABEL[row.status]}
                                title={row.reason ?? CHILD_LABEL[row.status]}
                                data-status={row.status}
                            >
                                {MARKS[row.status]}
                            </span>
                        </button>
                    </li>
                ))}
            </ul>
        </li>
    )
}
