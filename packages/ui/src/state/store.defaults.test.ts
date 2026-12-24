import { describe, expect, it } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

const model = (current: string) => ({
    id: 'model',
    name: 'Model',
    type: 'select',
    currentValue: current,
    options: [
        { value: 'a', name: 'A' },
        { value: 'b', name: 'B' },
    ],
})

function engineWithChoices(extraModes: { id: string; name: string }[] = []) {
    const setup = fakeSetup()
    setup.engine.on('session/new', () => ({
        sessionId: `s${setup.engine.count('session/new')}`,
        modes: { ...MODES, availableModes: [...MODES.availableModes, ...extraModes] },
        configOptions: [model('a')],
    }))
    setup.engine.on('session/set_mode', () => ({}))
    setup.engine.on('session/set_config_option', p => ({
        configOptions: [model(p.value as string)],
    }))
    return setup
}

describe('SayaStore: defaults for new chats', () => {
    it('applies the default mode and model right after a chat opens', async () => {
        const { client, engine } = engineWithChoices()
        const store = make(client)
        store.setNewChatDefaults({ mode: 'read-only', model: 'b' })
        await begin(store)
        const view = store.active()!
        expect(view.modes?.currentModeId).toBe('read-only')
        expect(view.configOptions[0]).toMatchObject({ currentValue: 'b' })
        expect(engine.count('session/set_mode')).toBe(1)
        expect(engine.count('session/set_config_option')).toBe(1)
    })

    it('asks for nothing when the chat already has the default', async () => {
        const { client, engine } = engineWithChoices()
        const store = make(client)
        store.setNewChatDefaults({ mode: 'ask', model: 'a' })
        await begin(store)
        expect(engine.count('session/set_mode')).toBe(0)
        expect(engine.count('session/set_config_option')).toBe(0)
    })

    it('never applies a bypass mode, even if the engine listed one', async () => {
        const { client, engine } = engineWithChoices([{ id: 'bypass', name: 'Bypass permissions' }])
        const store = make(client)
        store.setNewChatDefaults({ mode: 'bypass' })
        await begin(store)
        expect(engine.count('session/set_mode')).toBe(0)
        expect(store.active()?.modes?.currentModeId).toBe('ask')
    })

    it('skips values the engine does not offer and leaves existing chats alone', async () => {
        const { client, engine } = engineWithChoices()
        const store = make(client)
        await begin(store)
        const first = store.getSnapshot().activeId!
        store.setNewChatDefaults({ mode: 'nope', model: 'zzz' })
        store.newChatIn('/w/2')
        await store.newSession()
        expect(engine.count('session/set_mode')).toBe(0)
        expect(engine.count('session/set_config_option')).toBe(0)
        store.setNewChatDefaults({ mode: 'read-only' })
        expect(store.getSnapshot().sessions[first]!.modes?.currentModeId).toBe('ask')
    })
})

describe('SayaStore: acting on a chat that is not the active one', () => {
    it('sends, changes mode and cancels in the chat named', async () => {
        const { client, engine } = engineWithChoices()
        const store = make(client)
        await begin(store, '/w/a')
        const a = store.getSnapshot().activeId!
        store.newChatIn('/w/b')
        await store.newSession()
        const b = store.getSnapshot().activeId!
        expect(await store.send('hello a', [], [], a)).toBe(true)
        const prompt = engine.received.filter(f => f.method === 'session/prompt').at(-1)!
        expect((prompt.params as { sessionId: string }).sessionId).toBe(a)
        await store.setMode('read-only', a)
        expect(store.getSnapshot().sessions[a]!.modes?.currentModeId).toBe('read-only')
        expect(store.getSnapshot().sessions[b]!.modes?.currentModeId).toBe('ask')
        expect(store.getSnapshot().activeId).toBe(b)
    })

    it('does not create a chat for an id it does not hold', async () => {
        const { client, engine } = engineWithChoices()
        const store = make(client)
        await begin(store)
        expect(await store.send('hi', [], [], 'ghost')).toBe(false)
        expect(engine.count('session/new')).toBe(1)
    })

    it('opens a recorded chat without taking the view, and marks a visible one as seen', async () => {
        const { client, engine } = engineWithChoices()
        engine.on('session/list', () => ({ sessions: [{ sessionId: 'old', cwd: '/w/o' }] }))
        engine.on('session/load', () => ({ modes: MODES, configOptions: [] }))
        const store = make(client)
        await begin(store)
        const active = store.getSnapshot().activeId
        await store.openSession('old', false)
        expect(store.getSnapshot().activeId).toBe(active)
        await until(() => expect(store.getSnapshot().sessions['old']).toBeDefined())
        store.setAlsoVisible('old')
        store.dispatch('old', { type: 'unread', kind: 'done' })
        store.setAlsoVisible('old')
        expect(store.getSnapshot().sessions['old']!.unread).toBeUndefined()
    })
})
