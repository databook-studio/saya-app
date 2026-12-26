import { describe, expect, it } from 'vitest'
import { fakeSetup, MODES, SILENT } from '../../test/fake-engine'
import { make, until } from '../../test/store-helpers'

/** A chat in view, set to accept edits, that the engine has recorded. */
async function chat(text = 'hi') {
    const { client, engine } = fakeSetup()
    engine.on('session/new', () => ({ sessionId: 's1', modes: MODES, configOptions: [] }))
    engine.on('session/load', () => ({ modes: MODES, configOptions: [] }))
    engine.on('session/close', () => ({}))
    engine.on('session/set_mode', () => ({}))
    engine.on('session/list', () => ({
        sessions: [{ sessionId: 's1', cwd: '/w', title: 'one' }],
    }))
    engine.on('session/prompt', () => (text === 'hold' ? SILENT : { stopReason: 'end_turn' }))
    const store = make(client)
    await store.start('/w')
    const sending = store.send(text)
    await until(() => expect(engine.count('session/prompt')).toBe(1))
    if (text !== 'hold') await sending
    return { store, engine }
}

describe('SayaStore: opening a chat again', () => {
    it('closes and loads it, keeps it in view, and gives its mode back', async () => {
        const { store, engine } = await chat()
        const mode = MODES.availableModes.at(-1)!.id
        await store.setMode(mode)
        const before = engine.count('session/set_mode')
        await store.openAgain('s1')
        const order = engine.received.map(f => f.method)
        expect(order.lastIndexOf('session/load')).toBeGreaterThan(order.indexOf('session/close'))
        expect(engine.count('session/set_mode')).toBe(before + 1)
        expect(store.getSnapshot().activeId).toBe('s1')
    })

    it('leaves a chat that is working alone, and says so', async () => {
        const { store, engine } = await chat('hold')
        await store.openAgain('s1')
        expect(engine.count('session/close')).toBe(0)
        expect(store.getSnapshot().notice).toMatch(/still working/)
    })

    it('takes no message while the chat is closed, and keeps it all when the close fails', async () => {
        const { store, engine } = await chat()
        engine.on('session/close', () => SILENT)
        const items = store.getSnapshot().sessions.s1!.items
        const reopening = store.openAgain('s1')
        await until(() => expect(engine.count('session/close')).toBe(1))
        expect(await store.send('too early')).toBe(false)
        expect(engine.count('session/prompt')).toBe(1)
        const id = engine.received.find(f => f.method === 'session/close')!.id
        engine.send({ id, error: { code: -32603, message: 'no' } })
        await reopening
        const view = store.getSnapshot().sessions.s1!
        expect(view.load).toBeUndefined()
        expect(view.items).toEqual(items)
        expect(store.getSnapshot().notice).toMatch(/no/)
    })
})
