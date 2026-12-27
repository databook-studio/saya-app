import { isObj, Reader, type Obj } from '../protocol/guards'
import { parseHelperStop, type HelperStop } from './helper'

export const WORKER_STATUSES = [
    'queued',
    'running',
    'waiting_approval',
    'paused',
    'done',
    'failed',
    'cancelled',
] as const
export type WorkerStatus = (typeof WORKER_STATUSES)[number]

/** Bounds the engine promises; the parser holds them too so a bad frame cannot grow the view. */
export const MAX_STEP_CHARS = 120
export const MAX_WORKER_FILES = 20

/** One worker of a team: a background worker of the session, as `_saya/team/list` describes it. */
export interface Worker {
    /** The worker's child session id: what "Open" shows. */
    id: string
    label: string
    profile?: string
    provider?: string
    model?: string
    agentType?: string
    skills: string[]
    allowWrite: boolean
    background: boolean
    status: WorkerStatus
    /** What cut it off, when a guard did. */
    stopped?: HelperStop
    step?: string
    files: string[]
    elapsedMs?: number
    tokens?: { input: number; output: number }
    /** Per-session counter, bumped on every change of any worker: an older update is stale. */
    seq?: number
    hasChanges?: boolean
}

/** One message between the lead, a worker and the user. */
export interface TeamMessage {
    id: string
    /** `lead`, `user` or a worker id. */
    from: string
    to: string
    text: string
    at: string
}

/** A live `session_info_update._meta.saya.team`: one worker changed, or one message was sent. */
export type TeamUpdate = { worker: Worker } | { message: TeamMessage }

/** `_meta.saya.worker` of a permission request: which worker is asking. */
export interface WorkerRef {
    id: string
    label: string
}

const str = (o: Obj, key: string): string | undefined =>
    typeof o[key] === 'string' ? (o[key] as string) : undefined
const strings = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []

/** Reads one worker. One that cannot be used is dropped (undefined), never thrown. */
export function parseWorker(value: unknown): Worker | undefined {
    if (!isObj(value)) return undefined
    const { id, status } = value
    if (typeof id !== 'string') return undefined
    if (typeof status !== 'string' || !(WORKER_STATUSES as readonly string[]).includes(status))
        return undefined
    const w: Worker = {
        id,
        label: str(value, 'label') ?? '',
        skills: strings(value.skills),
        allowWrite: value.allowWrite === true,
        background: value.background !== false,
        status: status as WorkerStatus,
        files: strings(value.files).slice(0, MAX_WORKER_FILES),
    }
    for (const key of ['profile', 'provider', 'model', 'agentType'] as const) {
        const v = str(value, key)
        if (v !== undefined) w[key] = v
    }
    const stopped = parseHelperStop(value.stopped)
    if (stopped) w.stopped = stopped
    const step = str(value, 'step')
    if (step !== undefined) w.step = step.slice(0, MAX_STEP_CHARS)
    if (typeof value.elapsedMs === 'number' && Number.isFinite(value.elapsedMs))
        w.elapsedMs = value.elapsedMs
    const t = value.tokens
    if (isObj(t) && typeof t.input === 'number' && typeof t.output === 'number')
        w.tokens = { input: t.input, output: t.output }
    if (typeof value.seq === 'number' && Number.isFinite(value.seq)) w.seq = value.seq
    if (typeof value.hasChanges === 'boolean') w.hasChanges = value.hasChanges
    return w
}

export function parseTeamMessage(value: unknown): TeamMessage | undefined {
    if (!isObj(value)) return undefined
    const { id, from, to, text, at } = value
    if (![id, from, to, text, at].every(v => typeof v === 'string')) return undefined
    return { id, from, to, text, at } as TeamMessage
}

/** `_saya/team/list`: the session's workers, finished ones included. */
export function parseTeamList(method: string, result: unknown): Worker[] {
    const r = new Reader(method)
    const o = r.obj(result, 'result')
    return r.arr(o, 'workers', 'result').flatMap(w => parseWorker(w) ?? [])
}

/** `_saya/team/messages`: newest last. */
export function parseTeamMessages(method: string, result: unknown): TeamMessage[] {
    const r = new Reader(method)
    const o = r.obj(result, 'result')
    return r.arr(o, 'messages', 'result').flatMap(m => parseTeamMessage(m) ?? [])
}

export function parseTeamUpdate(meta: unknown): TeamUpdate | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.team)) return undefined
    const worker = parseWorker(meta.saya.team.worker)
    if (worker) return { worker }
    const message = parseTeamMessage(meta.saya.team.message)
    return message ? { message } : undefined
}

export function parseWorkerRef(meta: unknown): WorkerRef | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.worker)) return undefined
    const w = meta.saya.worker
    if (typeof w.id !== 'string') return undefined
    return { id: w.id, label: typeof w.label === 'string' ? w.label : '' }
}
