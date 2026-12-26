import { describe, expect, it } from 'vitest'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'
import { initializeParams } from './client-params'
import { CapabilityError, ProtocolError } from './protocol/errors'
import { parsePromptResult } from './protocol/results'
import { parseSpendingNotice } from './saya/spending'
import type { SpendingChange } from './saya/spending-types'
import type { Transport } from './transport/types'

const OFFER = {
    version: 1,
    limits: ['chat', 'day', 'month'],
    nearPercent: 80,
    maxPrices: 50,
    currency: 'USD',
}
const SUM = { amount: 4.2, reported: 4, estimated: 0.2, calls: 31, unknownCalls: 2 }
const REPORT = {
    currency: 'USD',
    date: '2026-12-26',
    today: SUM,
    month: { ...SUM, amount: 61 },
    chat: { ...SUM, amount: 0.9 },
    limits: {
        chat: { amount: null, layer: 'default', editable: true },
        day: { amount: 5, spent: 4.2, state: 'near', layer: 'user', editable: true },
        month: { amount: 100, spent: 61, state: 'ok', layer: 'env', editable: false },
    },
    unpricedModels: [{ provider: 'openai_compatible', model: 'new-model', calls: 2 }],
    prices: [{ model: 'my-model', input: 1.4, output: 4.4, cachedInput: null }],
}

async function ready(spending: unknown = OFFER) {
    const ctx = setup()
    ctx.agent.on('initialize', () => ({
        ...INIT_RESULT,
        agentCapabilities: {
            ...INIT_RESULT.agentCapabilities,
            _meta: { saya: { setup: { version: 3 }, spending } },
        },
    }))
    ctx.agent.on('_saya/setup/plan', () => ({ planId: 'p', changes: [] }))
    await ctx.client.initialize()
    const get = (reply: unknown) => {
        ctx.agent.on('_saya/spending/get', () => reply)
        return ctx.client.saya.spending('s1')
    }
    return { ...ctx, get }
}

describe('reading what was spent', () => {
    it('is offered only by an engine that says so, in US dollars', async () => {
        expect((await ready()).client.capabilities?.saya.spending).toEqual({
            nearPercent: 80,
            maxPrices: 50,
        })
        const others = [undefined, null, true, { version: 2 }, { ...OFFER, currency: 'EUR' }]
        for (const other of others) {
            const { client, agent } = await ready(other ?? null)
            expect(client.capabilities?.saya.spending).toBeUndefined()
            await expect(client.saya.spending()).rejects.toBeInstanceOf(CapabilityError)
            const change = { limits: { day: 1 } }
            await expect(client.saya.setup.plan({ spending: change })).rejects.toBeInstanceOf(
                CapabilityError
            )
            expect(sent(agent, '_saya/spending/get')).toEqual([])
            expect(sent(agent, '_saya/setup/plan')).toEqual([])
        }
    })

    it('bounds what the offer itself says', async () => {
        const odd = { ...OFFER, nearPercent: -4, maxPrices: 1e12 }
        expect((await ready(odd)).client.capabilities?.saya.spending).toEqual({
            nearPercent: 80,
            maxPrices: 50,
        })
    })

    it('reads sums, limits, prices and models without one', async () => {
        const { agent, get } = await ready()
        const { currency: _c, ...rest } = REPORT
        expect(await get(REPORT)).toEqual({
            ...rest,
            limits: { ...REPORT.limits, chat: { layer: 'default', editable: true } },
            prices: [{ model: 'my-model', input: 1.4, output: 4.4 }],
            more: 0,
        })
        expect(sent(agent, '_saya/spending/get')[0]?.params).toEqual({ sessionId: 's1' })
        const problem = { code: 'unread', message: 'x'.repeat(9000) }
        expect((await get({ ...REPORT, problem })).problem?.message).toHaveLength(500)
        // A problem nobody can read is still one.
        expect((await get({ ...REPORT, problem: 'broken' })).problem).toEqual({
            code: 'unknown',
            message: '',
        })
    })

    it('refuses figures that are no amounts, instead of showing them', async () => {
        const { get } = await ready()
        const day = REPORT.limits.day
        const bad = [
            'text',
            { ...REPORT, currency: 'EUR' },
            { ...REPORT, today: { ...SUM, amount: -1 } },
            { ...REPORT, today: { ...SUM, amount: '4' } },
            { ...REPORT, today: { ...SUM, estimated: null } },
            { ...REPORT, month: { ...SUM, amount: 1e300 } },
            { ...REPORT, month: { ...SUM, calls: -3 } },
            { ...REPORT, month: { ...SUM, unknownCalls: 1.5 } },
            { ...REPORT, chat: 7 },
            { ...REPORT, limits: { ...REPORT.limits, day: undefined } },
            { ...REPORT, limits: { ...REPORT.limits, day: { ...day, amount: 0 } } },
            { ...REPORT, limits: { ...REPORT.limits, day: { ...day, spent: -2 } } },
            { ...REPORT, limits: { ...REPORT.limits, day: { ...day, layer: 'moon' } } },
            { ...REPORT, prices: 'none' },
        ]
        for (const reply of bad) await expect(get(reply)).rejects.toBeInstanceOf(ProtocolError)
    })

    it('takes a limit as fixed unless told plainly that it can be edited', async () => {
        const { get } = await ready()
        const day = { ...REPORT.limits.day, editable: 'yes', state: 'odd' }
        const read = await get({ ...REPORT, limits: { ...REPORT.limits, day } })
        expect(read.limits.day).toEqual({ amount: 5, spent: 4.2, layer: 'user', editable: false })
    })

    it('counts the models it leaves out: too many, too long, or unreadable', async () => {
        const { get } = await ready()
        const row = (model: unknown) => ({ provider: 'p', model, calls: 1 })
        const unpricedModels = [
            row('good'),
            row('x'.repeat(5000)),
            row(7),
            row('a\u0000b'),
            row(''),
            ...Array.from({ length: 5000 }, (_, i) => row(`m${i}`)),
        ]
        const read = await get({ ...REPORT, unpricedModels })
        expect(read.unpricedModels).toHaveLength(100)
        expect(read.unpricedModels[0]?.model).toBe('good')
        expect(read.more).toBe(unpricedModels.length - 100)
        const prices = [
            { model: 'a', input: -1, output: 2 },
            { model: 'b', input: 1, output: 2, cachedInput: 0 },
        ]
        expect((await get({ ...REPORT, prices })).prices).toEqual([
            { model: 'b', input: 1, output: 2, cachedInput: 0 },
        ])
    })
})

describe('changing limits and prices', () => {
    it('plans exactly what was asked', async () => {
        const { client, agent } = await ready()
        const change: SpendingChange = {
            limits: { day: 5, month: null },
            prices: [
                { model: 'm', input: 1, output: 0 },
                { model: 'n', remove: true },
            ],
        }
        await client.saya.setup.plan({ spending: change })
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual({ spending: change })
    })

    it('never sends a figure that JSON would turn into "remove the limit"', async () => {
        const { client, agent } = await ready()
        for (const day of [NaN, Infinity, -Infinity, undefined as never])
            await expect(
                client.saya.setup.plan({ spending: { limits: { day } } })
            ).rejects.toBeInstanceOf(RangeError)
        const prices = [{ model: 'm', input: NaN, output: 1 }]
        await expect(client.saya.setup.plan({ spending: { prices } })).rejects.toBeInstanceOf(
            RangeError
        )
        expect(sent(agent, '_saya/setup/plan')).toEqual([])
    })
})

describe('what the engine says by itself', () => {
    it('is asked for only by an app that shows it', () => {
        const caps = (spendingNotices?: boolean) =>
            initializeParams({
                transport: {} as Transport,
                ...(spendingNotices === undefined ? {} : { spendingNotices }),
            }).clientCapabilities
        expect(caps(true)).toEqual({ _meta: { saya: { spending: true } } })
        expect(caps(false)).toEqual({})
        expect(caps()).toEqual({})
    })

    it('is read by kind', () => {
        const near = { kind: 'near', limit: 'day', amount: 5, spent: 4.2, estimated: true }
        const message = 'words'
        const read = (params: object) =>
            parseSpendingNotice({ sessionId: 's1', message, ...params })
        expect(read(near)).toEqual({ sessionId: 's1', message, ...near })
        const model = { provider: 'p', model: 'm' }
        expect(read({ kind: 'noPrice', ...model })).toMatchObject({ kind: 'noPrice', ...model })
        expect(read({ kind: 'noUsage', ...model })).toMatchObject({ kind: 'noUsage', ...model })
        expect(read({ kind: 'problem', problem: { code: 'unsaved', message } })).toMatchObject({
            kind: 'problem',
            problem: { code: 'unsaved', message },
        })
    })

    it('is dropped when it cannot be read', () => {
        const near = { sessionId: 's1', kind: 'near', limit: 'day', amount: 5, spent: 4 }
        const bad = [
            null,
            'near',
            { ...near, sessionId: 7 },
            { ...near, kind: 'new' },
            { ...near, limit: 'year' },
            { ...near, amount: -5 },
            { ...near, spent: '4' },
            { sessionId: 's1', kind: 'noPrice', provider: 'p' },
            { sessionId: 's1', kind: 'noPrice', provider: 'p', model: 'x'.repeat(5000) },
        ]
        for (const params of bad) expect(parseSpendingNotice(params)).toBeUndefined()
    })

    it('names the limit a prompt stopped at, and drops what it cannot read', () => {
        const ended = (spending: unknown) =>
            parsePromptResult({
                stopReason: 'end_turn',
                _meta: { saya: { stopped: { reason: 'cost', spending } } },
            })
        const stop = { limit: 'day', amount: 5, spent: 5.1 }
        expect(ended(stop)).toEqual({ stopReason: 'end_turn', stopped: 'cost', spending: stop })
        for (const odd of [undefined, 7, { ...stop, limit: 'x' }, { ...stop, spent: -1 }])
            expect(ended(odd)).toEqual({ stopReason: 'end_turn', stopped: 'cost' })
    })
})
