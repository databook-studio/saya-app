import { describe, expect, it } from 'vitest'
import { fakeSetup, scriptedSetup, SILENT } from '../../test/fake-engine'
import { attachApprovals, begin, make, until } from '../../test/store-helpers'

/** Turns that stay open until the test ends them, so two chats can run at once. */
function heldTurns() {
    const { client, engine } = fakeSetup()
    const open = new Map<string, unknown>()
    engine.on('session/prompt', params => {
        const id = params.sessionId as string
        open.set(id, engine.received.filter(f => f.method === 'session/prompt').at(-1)!.id)
        engine.chunk(id, `working in ${id} `)
        return SILENT
    })
    const end = (id: string, outcome: object) => engine.send({ id: open.get(id), ...outcome })
    return {
        client,
        engine,
        finish: (id: string, stopReason = 'end_turn') => end(id, { result: { stopReason } }),
        fail: (id: string) => end(id, { error: { code: -32603, message: 'provider down' } }),
    }
}

describe('SayaStore: many chats at once', () => {
    it('starts with no folder: lists chats, opens nothing', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await store.start()
        expect(store.getSnapshot().engine.state).toBe('ready')
        expect(store.getSnapshot().activeId).toBeUndefined()
        expect(engine.count('session/new')).toBe(0)
    })

    it('keeps a turn running in the background when the user opens another chat', async () => {
        const { client, engine, finish } = heldTurns()
        const store = make(client)
        await begin(store, '/w/a')
        const a = store.getSnapshot().activeId!
        const sendingA = store.send('long job')
        await until(() => expect(store.getSnapshot().sessions[a]!.items.length).toBeGreaterThan(1))
        store.newChatIn('/w/b')
        void store.send('second job')
        await until(() => expect(store.getSnapshot().activeId).toBeDefined())
        const b = store.getSnapshot().activeId!
        expect(b).not.toBe(a)
        expect(store.getSnapshot().sessions[a]!.cwd).toBe('/w/a')
        expect(store.getSnapshot().sessions[b]!.cwd).toBe('/w/b')
        expect(engine.count('session/cancel')).toBe(0)
        expect(store.getSnapshot().sessions[a]!.turn.status).toBe('running')
        expect(store.getSnapshot().sessions[b]!.turn.status).toBe('running')
        finish(a)
        finish(b)
        await sendingA
    })

    it('routes updates to their own chat while another one is in view', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await begin(store, '/w/a')
        const a = store.getSnapshot().activeId!
        store.newChatIn('/w/b')
        await store.send('hi')
        const b = store.getSnapshot().activeId!
        engine.chunk(a, 'late news for A')
        await until(() => expect(store.getSnapshot().sessions[a]!.items).toHaveLength(1))
        expect(store.getSnapshot().sessions[b]!.items.some(i => i.kind === 'agent')).toBe(false)
        expect(store.getSnapshot().activeId).toBe(b)
    })

    it('marks a chat finished out of view as unread, and clears it when opened', async () => {
        const { client, finish } = heldTurns()
        const store = make(client)
        await begin(store, '/w/a')
        const a = store.getSnapshot().activeId!
        const sending = store.send('go')
        await until(() => expect(store.getSnapshot().sessions[a]!.turn.status).toBe('running'))
        store.newChatIn('/w/b')
        finish(a)
        await sending
        expect(store.getSnapshot().sessions[a]!.unread).toBe('done')
        store.select(a)
        expect(store.getSnapshot().sessions[a]!.unread).toBeUndefined()
    })

    it('does not mark the chat the user is looking at', async () => {
        const { client, finish } = heldTurns()
        const store = make(client)
        await begin(store, '/w/a')
        const a = store.getSnapshot().activeId!
        const sending = store.send('go')
        await until(() => expect(store.getSnapshot().sessions[a]!.turn.status).toBe('running'))
        finish(a)
        await sending
        expect(store.getSnapshot().sessions[a]!.unread).toBeUndefined()
    })

    it('marks a stopped and a failed background turn', async () => {
        const { client, finish, fail } = heldTurns()
        const store = make(client)
        await begin(store, '/w/a')
        const a = store.getSnapshot().activeId!
        const sendingA = store.send('one')
        await until(() => expect(store.getSnapshot().sessions[a]!.turn.status).toBe('running'))
        store.newChatIn('/w/b')
        void store.send('two')
        await until(() => expect(store.getSnapshot().activeId).toMatch(/^s\d+$/))
        expect(store.getSnapshot().activeId).not.toBe(a)
        const b = store.getSnapshot().activeId!
        await until(() => expect(store.getSnapshot().sessions[b]!.turn.status).toBe('running'))
        store.select(a)
        finish(a, 'cancelled')
        await sendingA
        expect(store.getSnapshot().sessions[a]!.unread).toBeUndefined()
        store.select(b)
        store.select(a)
        fail(b)
        await until(() => expect(store.getSnapshot().sessions[b]!.unread).toBe('failed'))
    })

    it('leaves an approval in a chat out of view pending until the user answers it', async () => {
        const { client } = scriptedSetup(0)
        const broker = attachApprovals(client)
        const store = make(client)
        await begin(store, '/w/a')
        const a = store.getSnapshot().activeId!
        void store.send('Update the launch summary')
        await until(() => expect(broker.getSnapshot()).toHaveLength(1))
        store.newChatIn('/w/b')
        await new Promise(resolve => setTimeout(resolve, 30))
        expect(broker.getSnapshot()).toHaveLength(1)
        expect(broker.getSnapshot()[0]!.request.sessionId).toBe(a)
        expect(store.getSnapshot().sessions[a]!.turn.status).toBe('running')
        broker.deny(broker.getSnapshot()[0]!.id)
        await until(() => expect(store.getSnapshot().sessions[a]!.turn.status).toBe('idle'))
    })

    it('closing a recorded chat that is not live needs no engine call; a live one is closed', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await begin(store)
        const id = store.getSnapshot().activeId!
        expect(await store.closeSession('never-opened')).toBe(true)
        expect(engine.count('session/close')).toBe(0)
        engine.on('session/close', () => ({}))
        expect(await store.closeSession(id)).toBe(true)
        expect(store.getSnapshot().sessions[id]).toBeUndefined()
    })
})
