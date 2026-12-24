import type { PlanEntry } from '@saya/acp-client'
import { PlanPanel } from './PlanPanel'

/** The plan as the engine reports it, with status ticks. */
export function TasksPane({ entries }: { entries: readonly PlanEntry[] }) {
    if (entries.length === 0) return <p className="saya-empty">The agent has not made a plan.</p>
    return <PlanPanel entries={entries} />
}
