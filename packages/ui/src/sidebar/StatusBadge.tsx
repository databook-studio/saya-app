import { Loader2, Square, TriangleAlert } from 'lucide-react'
import { STATUS_LABEL, type ChatStatus } from '../state/status'

/** The live status of a chat as a small mark with a text alternative. Idle shows nothing. */
export function StatusBadge({ status }: { status: ChatStatus }) {
    if (status === 'idle') return null
    const label = STATUS_LABEL[status]
    return (
        <span
            className="saya-status"
            role="img"
            aria-label={label}
            title={label}
            data-status={status}
        >
            {status === 'running' && <Loader2 size={12} aria-hidden="true" className="saya-spin" />}
            {status === 'failed' && <TriangleAlert size={12} aria-hidden="true" />}
            {status === 'stopped' && <Square size={10} aria-hidden="true" />}
            {(status === 'needs_you' || status === 'unread') && (
                <span className="saya-dot" aria-hidden="true" />
            )}
        </span>
    )
}
