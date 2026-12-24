import { isObj } from '../protocol/guards'

export const CHILD_SESSION_METHOD = '_saya/childSession'

export type ChildStatus = 'running' | 'done' | 'failed' | 'cancelled'

const STATUSES: readonly string[] = ['running', 'done', 'failed', 'cancelled']

/** A helper the model started: its own session under the one that started it. */
export interface ChildSessionNotice {
    parentSessionId: string
    childSessionId: string
    title: string
    status: ChildStatus
    /** What the helper reported, one line; only on a finished helper. */
    summary?: string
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
    if (typeof status !== 'string' || !STATUSES.includes(status)) return undefined
    const notice: ChildSessionNotice = {
        parentSessionId,
        childSessionId,
        title: typeof title === 'string' ? title : '',
        status: status as ChildStatus,
    }
    if (typeof summary === 'string') notice.summary = summary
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
