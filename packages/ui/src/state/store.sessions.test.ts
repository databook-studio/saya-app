import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT, MODES, scriptedSetup, SILENT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

describe('SayaStore: sessions', () => {
    it("keeps each session's updates apart while the user switches", async () => {
        const { client } = scriptedSetup(3)
        const store = make(client)
        await begin(store)
        const first = store.getSnapshot().activeId!
        await store.newSession()
        const second = store.getSnapshot().activeId!
        store.select(first)
        const sending = store.send('/help')
        store.select(second)
        await sending
        const { sessions } = store.getSnapshot()
        expect(sessions[first]!.items.some(i => i.kind === 'agent')).toBe(true)
        expect(sessions[second]!.items).toEqual([])
    })

    it('loads a recorded session by replaying its history', async () => {
        const { client } = scriptedSetup()
        const store = make(client)
        await begin(store)
        await store.openSession('past-2')
        const view = store.active()!
        expect(view.sessionId).toBe('past-2')
        expect(view.cwd).toBe('/work/notes')
        expect(view.items.map(i => i.kind)).toEqual(['user', 'agent'])
        expect(view.items[0]).toMatchObject({
            origin: 'engine',
            text: 'Summarise the meeting notes',
        })
        expect(view.modes?.currentModeId).toBe('ask')
    })

    it('replays a whole turn: tools, plan and usage, in the folder the chat was recorded in', async () => {
        const { client } = scriptedSetup()
        const store = make(client)
        await begin(store)
        await store.openSession('past-1')
        await until(() => expect(store.active()?.usage).toBeDefined())
        const view = store.active()!
        expect(view.items.map(i => i.kind).slice(0, 5)).toEqual([
            'user',
            'agent',
            'tool',
            'tool',
            'tool',
        ])
        expect(view.plan).toHaveLength(3)
        expect(view.usage).toEqual({ used: 70000, size: 200000 })
    })

    it('lists the sessions of every folder and loads one in its own folder', async () => {
        const { client } = scriptedSetup()
        const store = make(client)
        await store.start('/work/notes')
        const items = (store.getSnapshot().list as { items: { cwd: string }[] }).items
        expect(new Set(items.map(i => i.cwd))).toEqual(
            new Set(['/work/notes', '/work/launch-site'])
        )
        await store.openSession('past-4')
        expect(store.active()?.cwd).toBe('/work/launch-site')
    })

    it('selects an already open session instead of loading it again', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await begin(store)
        const id = store.getSnapshot().activeId!
        await store.newSession()
        await store.openSession(id)
        expect(store.getSnapshot().activeId).toBe(id)
        expect(engine.count('session/load')).toBe(0)
    })

    it('keeps a session that fails to load in view and says why', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/load', () => {
            throw { code: -32602, message: 'session is open elsewhere' }
        })
        const store = make(client)
        await begin(store)
        await store.openSession('gone')
        expect(store.getSnapshot().activeId).toBe('gone')
        expect(store.getSnapshot().sessions['gone']!.load).toMatchObject({
            status: 'failed',
            message: expect.stringContaining('session is open elsewhere'),
        })
        // Nothing is sent to a chat that did not open.
        expect(await store.send('hello', [], [], 'gone')).toBe(false)
        expect(engine.count('session/prompt')).toBe(0)
    })

    it('closes a session and moves to another', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/close', () => ({}))
        const store = make(client)
        await begin(store)
        const first = store.getSnapshot().activeId!
        await store.newSession()
        const second = store.getSnapshot().activeId!
        await store.closeSession(second)
        expect(store.getSnapshot().sessions[second]).toBeUndefined()
        expect(store.getSnapshot().activeId).toBe(first)
    })

    it('keeps a session open when the engine refuses to close it', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/close', () => {
            throw { code: -32000, message: 'busy' }
        })
        const store = make(client)
        await begin(store)
        const id = store.getSnapshot().activeId!
        await store.closeSession(id)
        expect(store.getSnapshot().sessions[id]).toBeDefined()
        expect(store.getSnapshot().notice).toContain('busy')
    })
})

describe('SayaStore: mode and model', () => {
    it('changes to a mode the engine offered, and waits for the engine first', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/set_mode', () => SILENT)
        const store = make(client)
        await begin(store)
        const done = store.setMode('read-only')
        await until(() => expect(store.active()?.settingsPending).toBe(true))
        expect(store.active()?.modes?.currentModeId).toBe('ask')
        const request = engine.received.find(f => f.method === 'session/set_mode')!
        engine.send({ id: request.id, result: {} })
        await done
        expect(store.active()?.modes?.currentModeId).toBe('read-only')
        expect(store.active()?.settingsPending).toBe(false)
    })

    it('refuses a bypass mode without asking the engine', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/new', () => ({
            sessionId: 's1',
            modes: {
                ...MODES,
                availableModes: [
                    ...MODES.availableModes,
                    { id: 'bypass', name: 'Bypass permissions' },
                ],
            },
            configOptions: [],
        }))
        const store = make(client)
        await begin(store)
        await store.setMode('bypass')
        await store.setMode('not-offered')
        expect(engine.count('session/set_mode')).toBe(0)
        expect(store.active()?.modes?.currentModeId).toBe('ask')
    })

    const withBypass = (allowed: boolean) => {
        const setup = fakeSetup()
        setup.engine.on('initialize', () => ({
            ...INIT,
            agentCapabilities: {
                ...INIT.agentCapabilities,
                _meta: { saya: { bypass: { allowed } } },
            },
        }))
        setup.engine.on('session/set_mode', () => ({}))
        setup.engine.on('session/new', () => ({
            sessionId: 's1',
            modes: {
                ...MODES,
                availableModes: [
                    ...MODES.availableModes,
                    { id: 'bypass', name: 'Bypass', _meta: { saya: { dangerous: true } } },
                ],
            },
            configOptions: [],
        }))
        return setup
    }

    it('switches to bypass only when the engine allows it and marks it dangerous', async () => {
        const { client, engine } = withBypass(true)
        const store = make(client)
        await begin(store)
        expect(store.getSnapshot().features.bypass).toBe(true)
        await store.setMode('bypass')
        expect(engine.count('session/set_mode')).toBe(1)
        expect(store.active()?.modes?.currentModeId).toBe('bypass')
    })

    it('does not offer bypass when the engine says it is not allowed', async () => {
        const { client, engine } = withBypass(false)
        const store = make(client)
        await begin(store)
        expect(store.getSnapshot().features.bypass).toBeUndefined()
        await store.setMode('bypass')
        expect(engine.count('session/set_mode')).toBe(0)
    })

    it('shows a refused mode change as a notice and leaves the mode alone', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/set_mode', () => {
            throw { code: -32000, message: 'a switch never widens a narrower session' }
        })
        const store = make(client)
        await begin(store)
        await store.setMode('accept-edits')
        expect(store.active()?.modes?.currentModeId).toBe('ask')
        expect(store.getSnapshot().notice).toContain('never widens')
        expect(store.active()?.settingsPending).toBe(false)
    })

    const modelSession = () => ({
        sessionId: 's1',
        modes: MODES,
        configOptions: [
            {
                id: 'model',
                name: 'Model',
                type: 'select',
                currentValue: 'a',
                options: [
                    { value: 'a', name: 'A' },
                    { value: 'b', name: 'B' },
                ],
            },
        ],
    })

    it('switches the model among the values the engine offered', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/new', modelSession)
        engine.on('session/set_config_option', params => ({
            configOptions: [
                {
                    id: 'model',
                    name: 'Model',
                    type: 'select',
                    currentValue: params.value,
                    options: [
                        { value: 'a', name: 'A' },
                        { value: 'b', name: 'B' },
                    ],
                },
            ],
        }))
        const store = make(client)
        await begin(store)
        await store.setModel('c')
        expect(engine.count('session/set_config_option')).toBe(0)
        await store.setModel('b')
        expect(store.active()?.configOptions[0]).toMatchObject({ currentValue: 'b' })
    })

    it('does nothing when the session reports no model option', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await begin(store)
        await store.setModel('b')
        expect(engine.count('session/set_config_option')).toBe(0)
    })
})
