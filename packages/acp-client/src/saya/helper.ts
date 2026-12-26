import type { Obj } from '../protocol/guards'
import { stopGuardOf, type StopGuard } from '../protocol/stop-guard'
import { CHILD_STATUSES, type ChildStatus } from './child-status'
import { spendingStopOf } from './spending'
import type { SpendingStop } from './spending-types'

/** Why a helper was cut off: the guard, and the spending limit when it was one. */
export interface HelperStop {
    guard: StopGuard
    spending?: SpendingStop
}

/** What the engine saved of a helper, on its row in the list and on the load of its chat. */
export interface HelperFacts {
    status: ChildStatus
    /** What it was asked to do, in a few words: its name while it ran. */
    description?: string
    stopped?: HelperStop
}

/** Longer than any name the engine gives one. */
const MAX_NAME = 200

/** Reads `stopped`, the same object a paused prompt answers. One it cannot read is dropped. */
export function parseHelperStop(stopped: unknown): HelperStop | undefined {
    const meta = { saya: { stopped } }
    const guard = stopGuardOf(meta)
    if (!guard) return undefined
    const spending = guard === 'cost' ? spendingStopOf(meta) : undefined
    return { guard, ...(spending ? { spending } : {}) }
}

/** Reads a helper's `_meta.saya`. Nothing for one that was saved before the engine kept this. */
export function parseHelperFacts(saya: Obj | undefined): HelperFacts | undefined {
    const status = CHILD_STATUSES.find(known => known === saya?.status)
    if (!saya || !status) return undefined
    const { description } = saya
    const stopped = parseHelperStop(saya.stopped)
    return {
        status,
        ...(typeof description === 'string' && description.trim()
            ? { description: description.slice(0, MAX_NAME) }
            : {}),
        ...(stopped ? { stopped } : {}),
    }
}
