import type { SpendingReport } from '@saya/acp-client'

/** Close to the day's limit, with one model whose cost is not known. */
export const REPORT: SpendingReport = {
    date: '2026-12-26',
    today: { amount: 4.2, reported: 4, estimated: 0.2, calls: 31, unknownCalls: 2 },
    month: { amount: 61, reported: 61, estimated: 0, calls: 512, unknownCalls: 2 },
    limits: {
        chat: { layer: 'default', editable: true },
        day: { amount: 5, spent: 4.2, state: 'near', layer: 'user', editable: true },
        month: { amount: 100, spent: 61, state: 'ok', layer: 'user', editable: true },
    },
    unpricedModels: [{ provider: 'openai_compatible', model: 'new-model', calls: 2 }],
    more: 0,
    prices: [{ model: 'my-model', input: 1.375, output: 4.4 }],
}

/** The same as the engine puts it on the wire. */
export const WIRE = {
    ...REPORT,
    currency: 'USD',
    limits: { ...REPORT.limits, chat: { amount: null, layer: 'default', editable: true } },
}

export const SPENDING = {
    version: 1,
    limits: ['chat', 'day', 'month'],
    nearPercent: 80,
    maxPrices: 50,
    currency: 'USD',
}
