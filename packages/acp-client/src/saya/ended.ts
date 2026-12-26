import { spendingStopOf } from './spending'
import type { SpendingStop } from './spending-types'
import { isObj } from '../protocol/guards'
import { stopGuardOf, type StopGuard } from '../protocol/stop-guard'

export const TURN_ENDINGS = ['cancelled', 'paused', 'limit', 'failed'] as const
export type TurnEnding = (typeof TURN_ENDINGS)[number]

/** How a turn that did not finish ended (`_meta.saya.ended` of a replayed turn). */
export interface TurnEnded {
    how: TurnEnding
    /** A short reason in the engine's words; may be empty. */
    reason: string
    /** The guard that paused it, where the engine names one (`_meta.saya.stopped.reason`). */
    stopped?: StopGuard
    /** The spending limit it paused at, when the engine saved which. */
    spending?: SpendingStop
    /** Files it had changed, where the engine knows them. */
    files: string[]
    /** How many more it changed than are listed. */
    moreFiles: number
    messageId?: string
}

/** A display aid on a replay: a block this app cannot read is dropped, never a failed load. */
export function parseTurnEnded(meta: unknown): TurnEnded | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.ended)) return undefined
    const { how, reason, files, moreFiles } = meta.saya.ended
    const known = TURN_ENDINGS.find(k => k === how)
    if (!known) return undefined
    const out: TurnEnded = {
        how: known,
        reason: typeof reason === 'string' ? reason : '',
        files: Array.isArray(files)
            ? files.filter((f): f is string => typeof f === 'string').slice(0, 20)
            : [],
        moreFiles: typeof moreFiles === 'number' && moreFiles > 0 ? moreFiles : 0,
    }
    const stopped = stopGuardOf(meta)
    if (stopped) out.stopped = stopped
    const spending = stopped === 'cost' ? spendingStopOf(meta) : undefined
    if (spending) out.spending = spending
    const id = meta.saya.messageId
    if (typeof id === 'string' && id !== '') out.messageId = id
    return out
}
