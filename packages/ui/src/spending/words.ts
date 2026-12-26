import type {
    LimitKind,
    SettingLayer,
    SpendingNotice,
    SpendingProblem,
    SpendingReport,
    SpendingStop,
} from '@saya/acp-client'
import { visible } from '../utils/visible'
import { moneyText, spentText } from './money'

/** What a limit is about, after "the spending limit for". */
export const ABOUT: Record<LimitKind, string> = {
    chat: 'this chat',
    day: 'today',
    month: 'this month',
}

/** Why a limit cannot be changed here. */
const SET_BY: Record<SettingLayer, string> = {
    default: 'It is set outside this page',
    user: 'It is set outside this page',
    project: 'It is set by this project’s own settings',
    env: 'It is set by an environment variable on this computer',
    cli: 'It was set when SAYA was started',
}
export const lockedText = (layer: SettingLayer): string =>
    `${SET_BY[layer]}, so it cannot be changed here.`

const PROBLEMS: Record<string, string> = {
    unsaved:
        'Some of what was spent could not be saved. It still counts until SAYA closes, and SAYA keeps trying to save it.',
    unread: 'What was spent before could not be read. Limits count only what is spent from now on.',
    newer: 'What was spent before was saved by a newer SAYA. Limits count only what this one spends.',
}
export const problemText = ({ code, message }: SpendingProblem): string =>
    PROBLEMS[code] ?? (message || 'The record of what was spent is not complete.')

export const callsText = (n: number): string => (n === 1 ? '1 call' : `${n} calls`)

/** Beside a sum and its limit: what neither includes. */
export const uncounted = (calls: number): string | undefined =>
    calls === 0 ? undefined : `Not counted: ${callsText(calls)} whose cost is not known.`

export const spentOf = ({ amount, spent }: SpendingStop): string =>
    `${spentText(spent)} of ${moneyText(amount)} is spent.`

/** Why the turn paused, on its card. */
export const stopText = (stop: SpendingStop): string =>
    `SAYA paused: the spending limit for ${ABOUT[stop.limit]} is reached. ` +
    `${spentOf(stop)} Nothing is lost: raise the limit, then continue.`

/** One quiet line. It names no running total, so it stays true until the limit is reached. */
export function noteText(notice: SpendingNotice): string {
    switch (notice.kind) {
        case 'near': {
            const line = `Close to the spending limit for ${ABOUT[notice.limit]} (${moneyText(notice.amount)}).`
            return notice.estimated ? `${line} Part of what is spent is an estimate.` : line
        }
        case 'noPrice':
            return `SAYA does not know what ${visible(notice.model)} costs, so your spending limit does not count it.`
        case 'noUsage':
            return `The provider did not say how much ${visible(notice.model)} was used, so your spending limit does not count that.`
        case 'problem':
            return problemText(notice.problem)
    }
}

/** Models with calls no limit counts, by whether they have a price of the person's by now. */
export function unknownCosts(report: SpendingReport) {
    const priced = new Set(report.prices.map(p => p.model))
    return {
        toPrice: report.unpricedModels.filter(m => !priced.has(m.model)),
        pricedSince: report.unpricedModels.filter(m => priced.has(m.model)),
    }
}
