import { RpcCode } from '@saya/acp-client'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, scriptedSetup, SILENT } from '../../test/fake-engine'
import { attachApprovals, make, until } from '../../test/store-helpers'

describe('SayaStore: start', () => {
    it("connects and lists the folder's chats; a session opens on demand", async () => {
        const { client } = scriptedSetup()
        const store = make(client)
        await store.start('/work/notes')
        const state = store.getSnapshot()
        expect(state.engine).toMatchObject({ state: 'ready', name: 'Saya' })
        expect(state.features).toEqual({
            attach: { maxItems: 8, maxItemBytes: 16384, maxTotalBytes: 65536 },
            list: true,
            load: true,
            close: true,
            image: true,
            jobs: true,
            mcp: false,
            grants: false,
            memory: true,
            fork: true,
            rewind: ['conversation', 'files', 'both'],
            rewindFirst: 'msg-0',
            skills: true,
            search: true,
            instructions: true,
        })
        expect(state.list).toMatchObject({ status: 'ready' })
        expect(Object.keys(state.sessions)).toHaveLength(0)
        await store.newSession()
        expect(store.active()?.modes?.currentModeId).toBe('ask')
    })

    it('is idempotent: a second start does not connect again', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await store.start('/w')
        await store.start('/w')
        expect(engine.count('initialize')).toBe(1)
        expect(engine.count('session/new')).toBe(0)
    })

    it('starting on another folder switches to it without opening a session', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await store.start('/w')
        await store.start('/other')
        expect(store.getSnapshot().workspace).toBe('/other')
        expect(engine.count('session/new')).toBe(0)
    })

    it('reports an engine this app cannot talk to', async () => {
        const { client, engine } = fakeSetup()
        engine.on('initialize', () => ({ protocolVersion: 9, agentCapabilities: {} }))
        const store = make(client)
        await store.start('/w')
        expect(store.getSnapshot().engine).toMatchObject({
            state: 'incompatible',
            engineProtocol: 9,
        })
        expect(engine.count('session/new')).toBe(0)
    })

    it("reports a missing key with the engine's own message", async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/new', () => {
            throw { code: RpcCode.InvalidParams, message: 'no API key found for provider' }
        })
        const store = make(client)
        await store.start('/w')
        await store.send('hello')
        expect(store.getSnapshot().engine).toMatchObject({ state: 'missing_key' })
        expect(store.getSnapshot().engine).toHaveProperty(
            'message',
            expect.stringContaining('no API key found')
        )
    })

    it('shows a failed session open as a notice that can be dismissed', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/new', () => {
            throw { code: -32000, message: 'folder is not allowed' }
        })
        const store = make(client)
        await store.start('/w')
        await store.send('hello')
        expect(store.getSnapshot().engine.state).toBe('ready')
        expect(store.getSnapshot().notice).toContain('folder is not allowed')
        store.dismissNotice()
        expect(store.getSnapshot().notice).toBeUndefined()
    })

    it('keeps the list in an error state when listing fails, and recovers on refresh', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/list', () => {
            throw { code: -32000, message: 'index unavailable' }
        })
        const store = make(client)
        await store.start('/w')
        await until(() => expect(store.getSnapshot().list).toMatchObject({ status: 'error' }))
        engine.on('session/list', () => ({
            sessions: [{ sessionId: 'p', cwd: '/w', title: 'Old' }],
        }))
        await store.refreshList()
        expect(store.getSnapshot().list).toMatchObject({
            status: 'ready',
            items: [{ sessionId: 'p' }],
        })
    })

    it('turns a closed connection into a crashed engine', async () => {
        const { client, pair } = fakeSetup()
        const store = make(client)
        await store.start('/w')
        pair.client.fail(new Error('exit code 1'))
        await until(() => expect(store.getSnapshot().engine.state).toBe('crashed'))
    })

    it('hides features the engine did not advertise', async () => {
        const { client, engine } = fakeSetup()
        engine.on('initialize', () => ({ protocolVersion: 1, agentCapabilities: {} }))
        const store = make(client)
        await store.start('/w')
        expect(store.getSnapshot().features).toEqual({
            list: false,
            load: false,
            close: false,
            image: false,
            jobs: false,
            mcp: false,
            grants: false,
            memory: false,
            skills: false,
            search: false,
            instructions: false,
        })
        expect(store.getSnapshot().list).toEqual({ status: 'ready', items: [] })
    })
})

describe('SayaStore: turns', () => {
    it('streams an answer into the transcript and ends idle', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', params => {
            engine.chunk(params.sessionId as string, 'Hello ')
            engine.chunk(params.sessionId as string, 'world')
            return { stopReason: 'end_turn' }
        })
        const store = make(client)
        await store.start('/w')
        await store.send('  hi  ')
        await until(() =>
            expect(store.active()?.items.at(-1)).toMatchObject({
                kind: 'agent',
                text: 'Hello world',
            })
        )
        expect(store.active()?.turn.status).toBe('idle')
        expect(store.active()?.items[0]).toMatchObject({ kind: 'user', text: 'hi' })
    })

    it('ignores empty prompts, prompts while running, and prompts over the bound', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => SILENT)
        const store = make(client)
        await store.start('/w')
        await store.newSession()
        await store.send('   ')
        await store.send('x'.repeat(256 * 1024 + 1))
        expect(engine.count('session/prompt')).toBe(0)
        void store.send('first')
        await store.send('second')
        expect(engine.count('session/prompt')).toBe(1)
    })

    it('shows a failed prompt as an error and gives the text back', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => {
            throw { code: -32000, message: 'provider refused' }
        })
        const store = make(client)
        await store.start('/w')
        await store.send('my draft')
        expect(store.active()?.turn.status).toBe('idle')
        expect(store.active()?.items.at(-1)).toMatchObject({ kind: 'notice', level: 'error' })
        expect(store.active()?.failedPrompt?.text).toBe('my draft')
    })

    it('cancel stops the turn, and removes an approval that was waiting', async () => {
        const { client } = scriptedSetup(2)
        const store = make(client)
        await store.start('/w')
        const sending = store.send('update the summary')
        const broker = attachApprovals(client)
        await until(() => expect(broker.getSnapshot()).toHaveLength(1))
        await store.cancel()
        expect(store.active()?.turn.status).toBe('cancelling')
        await sending
        expect(store.active()?.turn.status).toBe('idle')
        expect(broker.getSnapshot()).toHaveLength(0)
        expect(store.active()?.items.at(-1)).toMatchObject({ text: 'Stopped.' })
    })

    it('cancel does nothing when idle', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await store.start('/w')
        await store.cancel()
        expect(engine.count('session/cancel')).toBe(0)
    })

    it('runs a whole scripted turn when the user allows the edit', async () => {
        const { client } = scriptedSetup()
        const store = make(client)
        await store.start('/w')
        const sending = store.send('update the summary')
        const broker = attachApprovals(client)
        await until(() => expect(broker.getSnapshot()).toHaveLength(1))
        broker.choose(broker.getSnapshot()[0]!.id, 'allow')
        await sending
        const view = store.active()!
        expect(view.tools['t2']?.status).toBe('completed')
        expect(view.usage).toEqual({ used: 70000, size: 200000 })
        expect(view.plan.every(p => p.status === 'completed')).toBe(true)
    })

    it('records a rejected edit as failed', async () => {
        const { client } = scriptedSetup()
        const store = make(client)
        await store.start('/w')
        const sending = store.send('update the summary')
        const broker = attachApprovals(client)
        await until(() => expect(broker.getSnapshot()).toHaveLength(1))
        broker.deny(broker.getSnapshot()[0]!.id)
        await sending
        expect(store.active()?.tools['t2']?.status).toBe('failed')
    })
})

describe('SayaStore: odd input', () => {
    it('warns about a protocol error without changing what is shown', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const { client, engine } = fakeSetup()
        const store = make(client)
        await store.start('/w')
        engine.send({
            method: 'session/update',
            params: { sessionId: 's1', update: { sessionUpdate: 'plan' } },
        })
        await until(() => expect(warn).toHaveBeenCalled())
        expect(store.getSnapshot().engine.state).toBe('ready')
        warn.mockRestore()
    })

    it('ignores notifications it does not know', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await store.start('/w')
        await until(() => expect(store.getSnapshot().list.status).toBe('ready'))
        const before = store.getSnapshot()
        engine.send({ method: 'future/thing', params: {} })
        await new Promise(resolve => setTimeout(resolve, 5))
        expect(store.getSnapshot()).toBe(before)
    })
})
