import { Reader } from '../protocol/guards'
import { parseConfigOptions, type ConfigOption } from '../protocol/config-options'
import { parseWorkspaceAccess, type WorkspaceAccess } from './workspace'

export const FORK_METHOD = '_saya/forkSession'
export const REWIND_METHOD = '_saya/rewind'

/** What a rewind puts back: the conversation, the files a later turn edited, or both. */
export type RewindScope = 'conversation' | 'files' | 'both'

export interface RewindRequest {
    sessionId: string
    /** The turn to go back to the end of (`msg-<n>`). */
    messageId: string
    scope: RewindScope
    /** True: change nothing, say what would change. */
    dryRun: boolean
}

export interface RewindResult {
    dryRun: boolean
    /** Turns dropped (a dry run: that would be dropped). */
    turnsRemoved: number
    /** Files written back (a dry run: files a later turn edited). */
    files: string[]
    /** Files left alone because something else changed them since. */
    skipped: string[]
    /** A command ran after that message: what it changed is not put back. */
    commandsRan?: boolean
}

/** The new session a fork opened, in the same folder. */
export interface ForkResult {
    sessionId: string
    configOptions: ConfigOption[]
    workspace?: WorkspaceAccess
}

const strings = (r: Reader, o: Record<string, unknown>, key: string): string[] =>
    r.arr(o, key, 'result').filter((v): v is string => typeof v === 'string')

export function parseRewindResult(value: unknown): RewindResult {
    const r = new Reader(REWIND_METHOD)
    const o = r.obj(value, 'result')
    const dryRun = o.dryRun
    if (typeof dryRun !== 'boolean') return r.fail('result.dryRun', 'a boolean')
    return {
        dryRun,
        turnsRemoved: r.num(o, 'turnsRemoved', 'result'),
        files: strings(r, o, 'files'),
        skipped: strings(r, o, 'skipped'),
        ...(typeof o.commandsRan === 'boolean' ? { commandsRan: o.commandsRan } : {}),
    }
}

export function parseForkResult(value: unknown): ForkResult {
    const r = new Reader(FORK_METHOD)
    const o = r.obj(value, 'result')
    const workspace = parseWorkspaceAccess(o._meta)
    return {
        sessionId: r.str(o, 'sessionId', 'result'),
        configOptions:
            o.configOptions === undefined
                ? []
                : parseConfigOptions(r, o.configOptions, 'result.configOptions'),
        ...(workspace ? { workspace } : {}),
    }
}
