import { GitPullRequest } from 'lucide-react'
import type { PrChecks, PrStatus } from './types'

const STATE = { OPEN: 'Open', MERGED: 'Merged', CLOSED: 'Closed' } as const
const CHECKS: Record<PrChecks, string> = {
    none: '',
    pending: 'Checks running',
    passing: 'Checks passing',
    failing: 'Checks failing',
}

type Props = {
    status: PrStatus | null
    /** Opens the address in the user's browser. */
    onOpen: (url: string) => void
}

/** The chat's pull request in the header: its state and its checks, in words. Click opens it. */
export function PrChip({ status, onOpen }: Props) {
    if (!status) return null
    const state = STATE[status.state]
    const checks = CHECKS[status.checks]
    const spoken = `Pull request ${state.toLowerCase()}${checks ? `, ${checks.toLowerCase()}` : ''}`
    return (
        <button
            type="button"
            className="saya-pr-chip"
            data-state={status.state.toLowerCase()}
            data-checks={status.checks}
            aria-label={`${spoken}. Open it in your browser`}
            title="Open the pull request"
            onClick={() => onOpen(status.url)}
        >
            <GitPullRequest size={14} aria-hidden="true" />
            <span>{state}</span>
            {checks && <span className="saya-pr-checks">{checks}</span>}
        </button>
    )
}
