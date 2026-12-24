import { describe, expect, it } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { PHASES_V2, phaseEngine } from '../../test/phase-engine'
import { begin, make, until } from '../../test/store-helpers'

const refusal =
    (message: string, code = -32002) =>
    () => {
        throw { code, message }
    }
const noticesOf = (store: ReturnType<typeof make>) =>
    store.active()?.items.flatMap(i => (i.kind === 'notice' ? [`${i.level}: ${i.text}`] : []))

describe('SayaStore: review and escalation are offered by version 2 only', () => {
    it('advertises them for version 2, not for version 1 or an engine without phases', async () => {
        const two = make(phaseEngine(true, 2).client)
        await two.start('/w')
        expect(two.getSnapshot().features.reviewEscalate).toBe(true)
        const one = make(phaseEngine(true, 1).client)
        await one.start('/w')
        expect(one.getSnapshot().features.reviewEscalate).toBeUndefined()
        const none = make(phaseEngine(false).client)
        await none.start('/w')
        expect(none.getSnapshot().features.reviewEscalate).toBeUndefined()
    })

    it('does nothing on a version 1 engine', async () => {
        const { client, engine } = phaseEngine(true, 1)
        const store = make(client)
        await begin(store)
        expect(await store.review()).toBeUndefined()
        await store.escalate()
        expect(engine.count('_saya/session/review') + engine.count('_saya/session/escalate')).toBe(
            0
        )
    })
})

describe('SayaStore: review', () => {
    it('shows the turn as running until the engine says the review ended', async () => {
        const { client, engine } = phaseEngine(true, 2)
        engine.on('_saya/session/review', () => SILENT)
        const store = make(client)
        await begin(store)
        const done = store.review()
        await until(() => expect(store.active()?.turn.status).toBe('running'))
        expect(engine.received.find(f => f.method === '_saya/session/review')?.params).toEqual({
            sessionId: 's1',
        })
        engine.reply('_saya/session/review', { stopReason: 'end_turn' })
        await done
        expect(store.active()?.turn.status).toBe('idle')
        expect(store.active()?.lastStopReason).toBe('end_turn')
    })

    it('puts the engine sentence in the transcript and hands it back when no review can run', async () => {
        const { client, engine } = phaseEngine(true, 2)
        engine.on('_saya/session/review', refusal('Review needs a git repository.'))
        const store = make(client)
        await begin(store)
        expect(await store.review()).toBe('Review needs a git repository.')
        expect(store.active()?.turn.status).toBe('idle')
        expect(noticesOf(store)).toEqual(['info: Review needs a git repository.'])
    })

    it('shows any other failure as an error notice and leaves the chat idle', async () => {
        const { client, engine } = phaseEngine(true, 2)
        engine.on('_saya/session/review', refusal('A review is already running.', -32001))
        const store = make(client)
        await begin(store)
        expect(await store.review()).toBeUndefined()
        expect(store.active()?.turn.status).toBe('idle')
        expect(noticesOf(store)?.[0]).toMatch(/^error: .*A review is already running/)
    })

    it('does not start while a turn runs', async () => {
        const { client, engine } = phaseEngine(true, 2)
        const store = make(client)
        await begin(store)
        store['dispatch']('s1', { type: 'prompt_sent', text: 'hi' })
        await store.review()
        expect(engine.count('_saya/session/review')).toBe(0)
    })
})

describe('SayaStore: escalate', () => {
    it('moves to the stronger model and reads the chat phases again', async () => {
        const { client, engine } = phaseEngine(true, 2)
        const escalated = { profile: 'planner', provider: 'anthropic', model: 'claude-x' }
        engine.on('_saya/session/escalate', () => escalated)
        engine.on('_saya/session/phaseModels', () => ({ ...PHASES_V2, escalated }))
        const store = make(client)
        await begin(store)
        await store.escalate()
        expect(engine.received.find(f => f.method === '_saya/session/escalate')?.params).toEqual({
            sessionId: 's1',
        })
        await until(() => expect(store.active()?.phases?.escalated).toEqual(escalated))
    })

    it('says why in the transcript when the engine refuses', async () => {
        const { client, engine } = phaseEngine(true, 2)
        engine.on('_saya/session/escalate', refusal('No stronger model is set up.'))
        const store = make(client)
        await begin(store)
        await store.escalate()
        expect(noticesOf(store)).toEqual(['error: No stronger model is set up.'])
    })
})
