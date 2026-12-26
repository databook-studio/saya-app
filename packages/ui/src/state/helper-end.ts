import type { HelperStop, LimitKind, WorkerStatus } from '@saya/acp-client'
import { ABOUT, spentOf } from '../spending/words'

/** How a helper stands, live or as the engine saved it. */
export interface HelperEnd {
    status: WorkerStatus
    /** What cut it off, as the engine says. */
    stopped?: HelperStop
    /** The spending limit that was reached when it ended, where the engine names none. */
    limit?: LimitKind
}

/** A limit cut it off: nothing went wrong, so it is not shown as a failure. */
export const wasCutOff = ({ status, stopped, limit }: HelperEnd): boolean =>
    status === 'failed' && (stopped !== undefined || limit !== undefined)

export const limitOf = (end: HelperEnd): LimitKind | undefined =>
    wasCutOff(end) ? (end.stopped?.spending?.limit ?? end.limit) : undefined

/** The status its marks show. */
export const shownStatus = (end: HelperEnd): WorkerStatus =>
    wasCutOff(end) ? 'paused' : end.status

/** Why it was cut off, to follow a colon. */
export function cutOffText(end: HelperEnd): string | undefined {
    if (!wasCutOff(end)) return undefined
    const limit = limitOf(end)
    if (limit) return `the spending limit for ${ABOUT[limit]} is reached`
    return end.stopped?.guard === 'cost' ? 'the spending limit is reached' : 'it reached a limit'
}

/** The line on a helper's own page; nothing for one that finished. */
export function endText(end: HelperEnd): string | undefined {
    const why = cutOffText(end)
    if (why) {
        const spending = end.stopped?.spending
        return `It stopped before it was done: ${why}.${spending ? ` ${spentOf(spending)}` : ''}`
    }
    if (end.status === 'failed') return 'It did not finish.'
    if (end.status === 'cancelled') return 'It was stopped before it was done.'
    return end.status === 'done' ? undefined : 'It is still working.'
}
