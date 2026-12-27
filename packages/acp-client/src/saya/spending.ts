import { isObj, Reader, type Obj } from '../protocol/guards'
import { SETTING_LAYERS } from './setup-types'
import {
    LIMIT_KINDS,
    LIMIT_STATES,
    type LimitKind,
    type SpendingChange,
    type SpendingLimit,
    type SpendingNotice,
    type SpendingPrice,
    type SpendingProblem,
    type SpendingReport,
    type SpendingStop,
    type SpendingSum,
    type UnpricedModel,
} from './spending-types'

export const SPENDING_GET_METHOD = '_saya/spending/get'
export const SPENDING_NOTICE_METHOD = '_saya/spending/notice'

/** Past any real sum of money: a larger figure is a mistake, and is not shown as one. */
const MAX_AMOUNT = 1e12
/** The longest model name a price can be given for. A cut name would be another model's. */
const MAX_NAME = 200
const MAX_ROWS = 100
const MAX_WORDS = 500
const DEFAULTS = { nearPercent: 80, maxPrices: 50 }

/** What the engine offers, in the one currency and shape this app can show. */
export function parseSpendingOffer(value: unknown): typeof DEFAULTS | undefined {
    if (!isObj(value) || value.version !== 1 || value.currency !== 'USD') return undefined
    const { nearPercent: near, maxPrices: most } = value
    const whole = (v: unknown, max: number): v is number =>
        Number.isSafeInteger(v) && (v as number) > 0 && (v as number) <= max
    return {
        nearPercent: whole(near, 100) ? near : DEFAULTS.nearPercent,
        maxPrices: whole(most, 1000) ? most : DEFAULTS.maxPrices,
    }
}

const isAmount = (v: unknown): v is number => typeof v === 'number' && v >= 0 && v <= MAX_AMOUNT
const isCount = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0
const isName = (v: unknown): v is string =>
    typeof v === 'string' && v !== '' && v.length <= MAX_NAME && !/\p{Cc}/u.test(v)
const words = (v: unknown): string => (typeof v === 'string' ? v.slice(0, MAX_WORDS) : '')

function amount(r: Reader, o: Obj, key: string, at: string): number {
    const v = o[key]
    return isAmount(v) ? v : r.fail(`${at}.${key}`, 'an amount')
}

function parseSum(r: Reader, value: unknown, at: string): SpendingSum {
    const o = r.obj(value, at)
    const count = (key: string) => {
        const v = o[key]
        return isCount(v) ? v : r.fail(`${at}.${key}`, 'a count')
    }
    return {
        amount: amount(r, o, 'amount', at),
        reported: amount(r, o, 'reported', at),
        estimated: amount(r, o, 'estimated', at),
        calls: count('calls'),
        unknownCalls: count('unknownCalls'),
    }
}

function parseLimit(r: Reader, value: unknown, at: string): SpendingLimit {
    const o = r.obj(value, at)
    const limit: SpendingLimit = {
        layer: r.oneOf(o, 'layer', at, SETTING_LAYERS),
        editable: o.editable === true,
    }
    if (o.amount === null || o.amount === undefined) return limit
    limit.amount = amount(r, o, 'amount', at)
    if (limit.amount === 0) r.fail(`${at}.amount`, 'above 0')
    if (o.spent !== undefined) limit.spent = amount(r, o, 'spent', at)
    const state = LIMIT_STATES.find(known => known === o.state)
    if (state) limit.state = state
    return limit
}

function parseUnpriced(item: unknown): UnpricedModel | undefined {
    if (!isObj(item) || !isName(item.model)) return undefined
    return {
        provider: isName(item.provider) ? item.provider : '',
        model: item.model,
        calls: isCount(item.calls) ? item.calls : 0,
    }
}

function parsePrice(item: unknown): SpendingPrice | undefined {
    if (!isObj(item) || !isName(item.model)) return undefined
    const { model, input, output, cachedInput } = item
    if (!isAmount(input) || !isAmount(output)) return undefined
    return { model, input, output, ...(isAmount(cachedInput) ? { cachedInput } : {}) }
}

/** A problem nobody can read is still said to be one. */
function parseProblem(value: unknown): SpendingProblem {
    const o = isObj(value) ? value : {}
    return { code: words(o.code) || 'unknown', message: words(o.message) }
}

export function parseSpending(value: unknown): SpendingReport {
    const r = new Reader(SPENDING_GET_METHOD)
    const o = r.obj(value, 'result')
    if (o.currency !== 'USD') r.fail('result.currency', 'USD')
    const limits = r.obj(o.limits, 'result.limits')
    const limit = (kind: LimitKind) => parseLimit(r, limits[kind], `result.limits.${kind}`)
    const unpriced = r.arr(o, 'unpricedModels', 'result')
    const unpricedModels = unpriced.flatMap(m => parseUnpriced(m) ?? []).slice(0, MAX_ROWS)
    const out: SpendingReport = {
        date: words(o.date),
        today: parseSum(r, o.today, 'result.today'),
        month: parseSum(r, o.month, 'result.month'),
        limits: { chat: limit('chat'), day: limit('day'), month: limit('month') },
        unpricedModels,
        more: unpriced.length - unpricedModels.length,
        prices: r
            .arr(o, 'prices', 'result')
            .flatMap(p => parsePrice(p) ?? [])
            .slice(0, MAX_ROWS),
    }
    if (o.chat !== undefined && o.chat !== null) out.chat = parseSum(r, o.chat, 'result.chat')
    if (o.problem !== undefined && o.problem !== null) out.problem = parseProblem(o.problem)
    return out
}

function parseStop(o: Obj): SpendingStop | undefined {
    const limit = LIMIT_KINDS.find(known => known === o.limit)
    if (!limit || !isAmount(o.amount) || !isAmount(o.spent)) return undefined
    return { limit, amount: o.amount, spent: o.spent }
}

/** The limit named in `_meta.saya.stopped.spending`; a display aid, so a bad one is dropped. */
export function spendingStopOf(meta: unknown): SpendingStop | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.stopped)) return undefined
    const { spending } = meta.saya.stopped
    return isObj(spending) ? parseStop(spending) : undefined
}

/** One the app cannot read is dropped: Settings still shows how things stand. */
export function parseSpendingNotice(params: unknown): SpendingNotice | undefined {
    if (!isObj(params) || typeof params.sessionId !== 'string') return undefined
    const { sessionId, kind, provider, model } = params
    const common = { sessionId, message: words(params.message) }
    if (kind === 'near') {
        const stop = parseStop(params)
        return stop && { ...common, kind, ...stop, estimated: params.estimated === true }
    }
    if (kind === 'noPrice' || kind === 'noUsage')
        return isName(model)
            ? { ...common, kind, provider: isName(provider) ? provider : '', model }
            : undefined
    if (kind === 'problem') return { ...common, kind, problem: parseProblem(params.problem) }
    return undefined
}

/** JSON writes a figure that is no number as `null`, which would remove the limit. */
export function checkSpendingChange({ limits = {}, prices = [] }: SpendingChange): void {
    const figures: unknown[] = Object.values(limits).filter(v => v !== null)
    for (const price of prices)
        if (!('remove' in price)) {
            figures.push(price.input, price.output)
            if (price.cachedInput !== undefined) figures.push(price.cachedInput)
        }
    if (!figures.every(Number.isFinite)) throw new RangeError('That is not an amount.')
}
