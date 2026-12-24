import type { PlanEntry } from '@saya/acp-client'
import { CheckCircle2, ChevronRight, Circle, Loader2 } from 'lucide-react'

type Props = {
    entries: readonly PlanEntry[]
    /** While the turn runs the list is open; afterwards it folds into its summary line. */
    running: boolean
}

const summary = (entries: readonly PlanEntry[]) => {
    const done = entries.filter(e => e.status === 'completed').length
    return done === entries.length
        ? `All ${done} tasks are done.`
        : `Plan · ${done} of ${entries.length} done`
}

/** The engine's task list for the turn: ticks, a spinner on the task in progress. */
export function PlanCard({ entries, running }: Props) {
    if (entries.length === 0) return null
    return (
        <details key={running ? 'live' : 'done'} className="saya-row saya-plan" open={running}>
            <summary>
                <ChevronRight size={12} aria-hidden="true" className="saya-thought-chevron" />
                {summary(entries)}
            </summary>
            <ul className="saya-plan-list" aria-label="Tasks">
                {entries.map((entry, i) => (
                    <li key={`${i}:${entry.content}`} data-status={entry.status}>
                        {entry.status === 'completed' && (
                            <CheckCircle2 size={14} aria-hidden="true" />
                        )}
                        {entry.status === 'in_progress' && (
                            <Loader2 size={14} aria-hidden="true" className="saya-spin" />
                        )}
                        {entry.status === 'pending' && <Circle size={14} aria-hidden="true" />}
                        <span className="saya-sr-only">
                            {entry.status === 'completed'
                                ? 'Done: '
                                : entry.status === 'in_progress'
                                  ? 'In progress: '
                                  : 'To do: '}
                        </span>
                        <span>{entry.content}</span>
                    </li>
                ))}
            </ul>
        </details>
    )
}
