import { isObj } from './guards'

/** The guards that can pause a turn (`_meta.saya.stopped.reason`). */
const STOP_GUARDS = ['noProgress', 'repeating', 'wallClock', 'cost', 'limit'] as const
export type StopGuard = (typeof STOP_GUARDS)[number]

export function stopGuardOf(meta: unknown): StopGuard | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.stopped)) return undefined
    const { reason } = meta.saya.stopped
    return STOP_GUARDS.find(known => known === reason)
}
