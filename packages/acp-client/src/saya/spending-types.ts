import type { SettingLayer } from './setup-types'

/** What a spending limit is about: one chat, a day or a month of the computer's calendar. */
export const LIMIT_KINDS = ['chat', 'day', 'month'] as const
export type LimitKind = (typeof LIMIT_KINDS)[number]

/** How a limit stands, as the engine judges it. */
export const LIMIT_STATES = ['ok', 'near', 'reached'] as const
export type LimitState = (typeof LIMIT_STATES)[number]

/** Every amount is in US dollars. */
export interface SpendingSum {
    /** All that is known: `reported` and `estimated` together. */
    amount: number
    reported: number
    estimated: number
    calls: number
    /** Calls whose cost is not known. No amount and no limit includes them. */
    unknownCalls: number
}

export interface SpendingLimit {
    /** Absent: there is no limit. */
    amount?: number
    spent?: number
    state?: LimitState
    layer: SettingLayer
    editable: boolean
}

export interface UnpricedModel {
    provider: string
    model: string
    calls: number
}

/** US dollars per million tokens. */
export interface SpendingPrice {
    model: string
    input: number
    output: number
    cachedInput?: number
}

/** The record of what was spent is not whole. */
export interface SpendingProblem {
    /** `unsaved`, `unread`, `newer`, or one this app does not know. */
    code: string
    message: string
}

export interface SpendingReport {
    date: string
    today: SpendingSum
    month: SpendingSum
    /** The chat that was asked about. */
    chat?: SpendingSum
    limits: Record<LimitKind, SpendingLimit>
    unpricedModels: UnpricedModel[]
    /** Models without a known price that are not listed: too many, or no name to show. */
    more: number
    prices: SpendingPrice[]
    problem?: SpendingProblem
}

/** The limit that paused a prompt. */
export interface SpendingStop {
    limit: LimitKind
    amount: number
    spent: number
}

export type SpendingNotice = { sessionId: string; message: string } & (
    | { kind: 'near'; limit: LimitKind; amount: number; spent: number; estimated: boolean }
    | { kind: 'noPrice' | 'noUsage'; provider: string; model: string }
    | { kind: 'problem'; problem: SpendingProblem }
)

/** What a plan may change. A limit of `null` is removed. */
export interface SpendingChange {
    limits?: Partial<Record<LimitKind, number | null>>
    prices?: (SpendingPrice | { model: string; remove: true })[]
}
