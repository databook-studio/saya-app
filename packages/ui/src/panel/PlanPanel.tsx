import type { PlanEntry } from '@saya/acp-client'
import { CheckCircle2, Circle, Loader2, type LucideIcon } from 'lucide-react'

const ICON: Record<PlanEntry['status'], { Icon: LucideIcon; label: string }> = {
    pending: { Icon: Circle, label: 'Not started' },
    in_progress: { Icon: Loader2, label: 'In progress' },
    completed: { Icon: CheckCircle2, label: 'Done' },
}

/** The model's task list, as the engine reports it. Hidden when there is none. */
export function PlanPanel({ entries }: { entries: readonly PlanEntry[] }) {
    if (entries.length === 0) return null
    const done = entries.filter(e => e.status === 'completed').length
    return (
        <section className="saya-plan" aria-label="Plan">
            <p className="saya-plan-summary">{`${done} of ${entries.length} done`}</p>
            <ol className="saya-plan-list">
                {entries.map((entry, i) => {
                    const { Icon, label } = ICON[entry.status]
                    return (
                        <li key={i} className="saya-plan-entry" data-status={entry.status}>
                            <Icon
                                size={14}
                                aria-hidden="true"
                                className={entry.status === 'in_progress' ? 'saya-spin' : undefined}
                            />
                            <span className="saya-sr-only">{`${label}: `}</span>
                            <span>{entry.content}</span>
                        </li>
                    )
                })}
            </ol>
        </section>
    )
}
