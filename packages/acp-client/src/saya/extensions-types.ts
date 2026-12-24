import { Reader } from '../protocol/guards'

export type JobStatus = 'running' | 'exited' | 'killed' | 'cancelled'

export interface JobSummary {
    /** Names its session, so the job methods carry no session id. */
    id: string
    /** The first line, redacted and cut by the engine. */
    command: string
    status: JobStatus
    exitCode?: number
    startedAt: string
}

export interface JobOutput {
    text: string
    offset: number
    nextOffset: number
    totalBytes: number
    droppedBytes: number
    status: JobStatus
    exitCode?: number
}

export interface JobStop {
    status: JobStatus
    exitCode?: number
}

export interface GrantEntry {
    /** Pass it back to remove it, exactly as listed. */
    id: string
    scope: 'session' | 'folder'
    rule: string
    /** Session grants: how many calls it has allowed. */
    calls?: number
    /** Folder rules: when it was saved. */
    savedAt?: string
}

export interface GrantsList {
    grants: GrantEntry[]
    /** Present only when a saved rule was refused on load. */
    diagnostics?: string[]
}

export interface GrantRemoval {
    removed: boolean
    /** `now` for a session grant, `next sessions` for a folder rule. */
    effective?: string
}

const JOB_STATUSES: readonly JobStatus[] = ['running', 'exited', 'killed', 'cancelled']

const status = (r: Reader, o: Record<string, unknown>, at: string): JobStatus =>
    r.oneOf(o, 'status', at, JOB_STATUSES)

function withExit<T extends { exitCode?: number }>(
    r: Reader,
    o: Record<string, unknown>,
    at: string,
    out: T
): T {
    const code = r.optNum(o, 'exitCode', at)
    if (code !== undefined) out.exitCode = code
    return out
}

export function parseJobs(method: string, value: unknown): JobSummary[] {
    const r = new Reader(method)
    return r.arr(r.obj(value, 'result'), 'jobs', 'result').map((item, i) => {
        const at = `result.jobs[${i}]`
        const j = r.obj(item, at)
        return withExit<JobSummary>(r, j, at, {
            id: r.str(j, 'id', at),
            command: r.optStr(j, 'command', at) ?? '',
            status: status(r, j, at),
            startedAt: r.optStr(j, 'startedAt', at) ?? '',
        })
    })
}

export function parseJobOutput(method: string, value: unknown): JobOutput {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    return withExit<JobOutput>(r, o, 'result', {
        text: r.str(o, 'text', 'result'),
        offset: r.num(o, 'offset', 'result'),
        nextOffset: r.num(o, 'nextOffset', 'result'),
        totalBytes: r.num(o, 'totalBytes', 'result'),
        droppedBytes: r.optNum(o, 'droppedBytes', 'result') ?? 0,
        status: status(r, o, 'result'),
    })
}

export function parseJobStop(method: string, value: unknown): JobStop {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    return withExit<JobStop>(r, o, 'result', { status: status(r, o, 'result') })
}

export function parseGrants(method: string, value: unknown): GrantsList {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const grants = r.arr(o, 'grants', 'result').map((item, i) => {
        const at = `result.grants[${i}]`
        const g = r.obj(item, at)
        const entry: GrantEntry = {
            id: r.str(g, 'id', at),
            scope: r.oneOf(g, 'scope', at, ['session', 'folder'] as const),
            rule: r.str(g, 'rule', at),
        }
        const calls = r.optNum(g, 'calls', at)
        const savedAt = r.optStr(g, 'savedAt', at)
        if (calls !== undefined) entry.calls = calls
        if (savedAt !== undefined) entry.savedAt = savedAt
        return entry
    })
    const list: GrantsList = { grants }
    const diagnostics = r.optArr(o, 'diagnostics', 'result')
    if (diagnostics)
        list.diagnostics = diagnostics.filter((d): d is string => typeof d === 'string')
    return list
}

export function parseGrantRemoval(method: string, value: unknown): GrantRemoval {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    const out: GrantRemoval = { removed: o.removed === true }
    const effective = r.optStr(o, 'effective', 'result')
    if (effective !== undefined) out.effective = effective
    return out
}

export const flag = (method: string, value: unknown, key: string): boolean =>
    new Reader(method).obj(value, 'result')[key] === true
