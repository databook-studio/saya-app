import { isObj } from '../protocol/guards'
import { CHILD_STATUSES, type ChildStatus } from './child-status'
import { parseHelperStop, type HelperStop } from './helper'

export type { ChildStatus }

export const CHILD_SESSION_METHOD = '_saya/childSession'

/** A helper the model started: its own session under the one that started it. */
export interface ChildSessionNotice {
    parentSessionId: string
    childSessionId: string
    title: string
    status: ChildStatus
    /** What the helper reported, one line; only on a finished helper. */
    summary?: string
    /** What cut it off, when a guard did. */
    stopped?: HelperStop
    /** Team engines (version 1+): a background worker, with how it was composed. */
    background?: boolean
    label?: string
    profile?: string
    provider?: string
    model?: string
    agentType?: string
    skills?: string[]
    allowWrite?: boolean
}

/**
 * Reads a `_saya/childSession` notification. A notice that cannot be used is dropped, never
 * thrown: a helper row is a display aid and must not take the event stream down.
 */
export function parseChildSession(params: unknown): ChildSessionNotice | undefined {
    if (!isObj(params)) return undefined
    const { parentSessionId, childSessionId, title, status, summary } = params
    if (typeof parentSessionId !== 'string' || typeof childSessionId !== 'string') return undefined
    const known = CHILD_STATUSES.find(s => s === status)
    if (!known) return undefined
    const notice: ChildSessionNotice = {
        parentSessionId,
        childSessionId,
        title: typeof title === 'string' ? title : '',
        status: known,
    }
    if (typeof summary === 'string') notice.summary = summary
    const stopped = parseHelperStop(params.stopped)
    if (stopped) notice.stopped = stopped
    if (typeof params.background === 'boolean') notice.background = params.background
    if (typeof params.allowWrite === 'boolean') notice.allowWrite = params.allowWrite
    for (const key of ['label', 'profile', 'provider', 'model', 'agentType'] as const) {
        const v = params[key]
        if (typeof v === 'string') notice[key] = v
    }
    if (Array.isArray(params.skills))
        notice.skills = params.skills.filter((v): v is string => typeof v === 'string')
    return notice
}
