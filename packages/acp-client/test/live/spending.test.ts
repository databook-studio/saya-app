import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseSpendingNotice, type SpendingNotice } from '../../src'
import { startProvider, type FakeProvider, type Step } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/**
 * Spending limits against a real engine, with a scripted model that says what each reply cost:
 * `SAYA_BIN=/path/to/saya npm run test:live`. An engine without them skips.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live spending limits (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    let model: FakeProvider
    const steps: Step[] = []
    const said: SpendingNotice[] = []

    beforeEach(async () => {
        steps.length = said.length = 0
        model = await startProvider(steps)
        engine = startEngine(bin as string, 'spending', {
            modelBaseUrl: model.baseUrl,
            spendingNotices: true,
        })
    })
    afterEach(async () => {
        await engine?.stop()
        await model?.stop()
    })

    async function open(skip: (note: string) => never) {
        const init = await engine.client.initialize()
        if (!init.capabilities.saya.spending) skip('the engine has no spending limits')
        engine.client.onEvent(event => {
            const notice = event.type === 'notification' && parseSpendingNotice(event.params)
            if (notice) said.push(notice)
        })
        return (await engine.client.newSession({ cwd: engine.workspace })).sessionId
    }
    const change = async (spending: Parameters<typeof plan>[0]) =>
        engine.client.saya.setup.apply((await plan(spending)).planId)
    const plan = (
        spending: NonNullable<
            Parameters<LiveEngine['client']['saya']['setup']['plan']>[0]['spending']
        >
    ) => engine.client.saya.setup.plan({ spending })

    it('says when a limit is near, pauses at it, and goes on once it is raised', async ctx => {
        const id = await open(note => ctx.skip(note))
        steps.push({ text: 'one', cost: 0.9 }, { text: 'two', cost: 0.3 }, { text: 'three' })
        await change({ limits: { day: 1 } })
        await engine.client.prompt(id, 'first')
        expect(said).toEqual([expect.objectContaining({ kind: 'near', limit: 'day', amount: 1 })])
        // It was started below the limit, so it is finished.
        expect((await engine.client.prompt(id, 'second')).stopped).toBeUndefined()
        const paused = await engine.client.prompt(id, 'third')
        expect(paused).toMatchObject({ stopped: 'cost', spending: { limit: 'day', amount: 1 } })
        expect(paused.spending?.spent).toBeCloseTo(1.2)
        expect(model.requests).toHaveLength(2)

        // It outlasts the engine, and a raise is followed at once.
        await engine.restart()
        await engine.client.initialize()
        await engine.client.loadSession({ sessionId: id, cwd: engine.workspace })
        const before = await engine.client.saya.spending(id)
        expect(before.limits.day).toMatchObject({ amount: 1, state: 'reached', editable: true })
        expect(before.chat?.amount).toBeCloseTo(1.2)
        await change({ limits: { day: 10 } })
        expect((await engine.client.prompt(id, 'Continue')).stopped).toBeUndefined()
        expect(model.requests).toHaveLength(3)
    })

    it('counts a model once the person has said what it costs', async ctx => {
        const id = await open(note => ctx.skip(note))
        steps.push({ text: 'one', cost: null }, { text: 'two', cost: null })
        await change({ limits: { day: 5 } })
        await engine.client.prompt(id, 'first')
        expect(said).toEqual([expect.objectContaining({ kind: 'noPrice', model: 'scripted' })])
        const before = await engine.client.saya.spending(id)
        expect(before.today).toMatchObject({ amount: 0, unknownCalls: 1 })
        expect(before.unpricedModels.map(m => m.model)).toEqual(['scripted'])
        await change({ prices: [{ model: 'scripted', input: 1, output: 2 }] })
        await engine.client.prompt(id, 'second')
        const after = await engine.client.saya.spending(id)
        expect(after.prices).toEqual([{ model: 'scripted', input: 1, output: 2 }])
        expect(after.today.estimated).toBeGreaterThan(0)
        expect(after.today.unknownCalls).toBe(1)
        await change({ prices: [{ model: 'scripted', remove: true }], limits: { day: null } })
        const last = await engine.client.saya.spending()
        expect(last.prices).toEqual([])
        expect(last.limits.day.amount).toBeUndefined()
    })
})
