import { describe, expect, it } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { make, until } from '../../test/store-helpers'

const methods = (engine: ReturnType<typeof fakeSetup>['engine']) =>
    engine.received.map(f => f.method).filter(Boolean)

function chatty() {
    const setup = fakeSetup()
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    return setup
}

describe('SayaStore: a chat is created on the first send', () => {
    it('starting connects and lists, but opens no session', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/work')
        const state = store.getSnapshot()
        expect(state.engine.state).toBe('ready')
        expect(state.list.status).toBe('ready')
        expect(state.activeId).toBeUndefined()
        expect(engine.count('session/new')).toBe(0)
    })

    it('the first send opens exactly one session in the folder, then prompts it', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/work')
        await expect(store.send('hello')).resolves.toBe(true)
        expect(methods(engine).filter(m => m === 'session/new' || m === 'session/prompt')).toEqual([
            'session/new',
            'session/prompt',
        ])
        expect(engine.received.find(f => f.method === 'session/new')?.params).toMatchObject({
            cwd: '/work',
        })
        expect(store.active()?.items[0]).toMatchObject({ kind: 'user', text: 'hello' })
    })

    it('later sends reuse the session', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/work')
        await store.send('one')
        await store.send('two')
        expect(engine.count('session/new')).toBe(1)
        expect(engine.count('session/prompt')).toBe(2)
    })

    it('says so and gives the text back when the session cannot be opened', async () => {
        const { client, engine } = chatty()
        engine.on('session/new', () => {
            throw { code: -32000, message: 'too many open sessions' }
        })
        const store = make(client)
        await store.start('/work')
        await expect(store.send('hello')).resolves.toBe(false)
        expect(engine.count('session/prompt')).toBe(0)
    })

    it('a second send while the session is still opening does not open another', async () => {
        const { client, engine } = chatty()
        engine.on('session/new', () => SILENT)
        const store = make(client)
        await store.start('/work')
        const first = store.send('one')
        await until(() => expect(store.getSnapshot().opening).toBe(true))
        await expect(store.send('two')).resolves.toBe(false)
        expect(engine.count('session/new')).toBe(1)
        engine.send({
            id: engine.received.find(f => f.method === 'session/new')!.id,
            result: { sessionId: 'sx', modes: null, configOptions: [] },
        })
        await first
        expect(engine.count('session/prompt')).toBe(1)
        expect(store.getSnapshot().opening).toBe(false)
    })

    it('newChat leaves the open session and the next send opens a fresh one', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/work')
        await store.send('one')
        const first = store.getSnapshot().activeId
        store.newChat()
        expect(store.getSnapshot().activeId).toBeUndefined()
        expect(engine.count('session/new')).toBe(1)
        await store.send('two')
        expect(store.getSnapshot().activeId).not.toBe(first)
        expect(engine.count('session/new')).toBe(2)
    })

    it('changing the folder opens nothing until the next send, which uses the new folder', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/work')
        await store.setWorkspace('/other')
        expect(store.getSnapshot().activeId).toBeUndefined()
        expect(engine.count('session/new')).toBe(0)
        await store.send('hi')
        expect(engine.received.find(f => f.method === 'session/new')?.params).toMatchObject({
            cwd: '/other',
        })
    })

    it('does nothing for empty text and does not open a session for it', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/work')
        await expect(store.send('   ')).resolves.toBe(true)
        expect(engine.count('session/new')).toBe(0)
    })
})
