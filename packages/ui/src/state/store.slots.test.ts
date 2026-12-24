import { describe, expect, it } from 'vitest'
import { fakeSetup, MODES, SILENT } from '../../test/fake-engine'
import { attachApprovals, make, until } from '../../test/store-helpers'
import { questionsFor } from './questions'

const BUSY_WORDS = 'Four chats are busy. Stop or finish one, then try again.'
const ALL = [...MODES.availableModes, { id: 'plan', name: 'Plan' }]

/**
 * An engine that keeps at most `limit` sessions open, records every chat that was prompted, and
 * forgets a chat's mode when it is loaded again (as the real one does).
 */
function limited(limit = 4) {
    const { client, engine } = fakeSetup()
    const open = new Set<string>()
    const recorded = new Set<string>()
    const held = new Map<string, unknown>()
    let made = 0
    const admit = (id: string) => {
        if (open.size >= limit) throw { code: -32600, message: 'too many open sessions' }
        open.add(id)
    }
    const modes = { currentModeId: 'ask', availableModes: ALL }
    engine.on('session/new', () => {
        admit(`s${++made}`)
        return { sessionId: `s${made}`, modes, configOptions: [] }
    })
    engine.on('session/load', p => {
        admit(p.sessionId as string)
        engine.chunk(p.sessionId as string, `history of ${String(p.sessionId)}`)
        return { modes, configOptions: [] }
    })
    engine.on('session/close', p => {
        open.delete(p.sessionId as string)
        return {}
    })
    engine.on('session/set_mode', () => ({}))
    engine.on('session/list', () => ({
        sessions: [...recorded].map(sessionId => ({ sessionId, cwd: '/w', title: sessionId })),
    }))
    engine.on('session/prompt', p => {
        const id = p.sessionId as string
        recorded.add(id)
        if ((p.prompt as { text: string }[])[0]!.text !== 'hold') return { stopReason: 'end_turn' }
        held.set(id, engine.received.at(-1)!.id)
        return SILENT
    })
    const closed = () =>
        engine.received
            .filter(f => f.method === 'session/close')
            .map(f => (f.params as { sessionId: string }).sessionId)
    return { client, engine, open, closed, held }
}

/** Starts a chat and sends in it, returning its id. */
async function chat(store: ReturnType<typeof make>, text = 'hi') {
    store.newChatIn('/w')
    const before = new Set(Object.keys(store.getSnapshot().sessions))
    const done = store.send(text)
    await until(() => expect(store.getSnapshot().activeId).toBeDefined())
    const id = Object.keys(store.getSnapshot().sessions).find(k => !before.has(k))!
    if (text !== 'hold') {
        await done
        await until(() => expect(recordedIn(store)).toContain(id))
    }
    return id
}
const recordedIn = (store: ReturnType<typeof make>) => {
    const { list } = store.getSnapshot()
    return list.status === 'ready' ? list.items.map(i => i.sessionId) : []
}

async function started(limit?: number) {
    const fake = limited(limit)
    const store = make(fake.client)
    await store.start('/w')
    return { ...fake, store }
}

describe('SayaStore: the engine keeps few chats open', () => {
    it('closes the least recently used idle chat, keeps its transcript, and reloads it', async () => {
        const { store, closed, engine, open } = await started()
        const ids: string[] = []
        for (let i = 0; i < 6; i++) ids.push(await chat(store))
        expect(closed()).toEqual([ids[0], ids[1]])
        expect(open.size).toBe(4)
        expect(store.getSnapshot().sessions[ids[0]!]!.items.length).toBeGreaterThan(0)
        await store.openSession(ids[0]!)
        expect(store.getSnapshot().activeId).toBe(ids[0])
        expect(engine.count('session/load')).toBe(1)
        expect(closed()).toEqual([ids[0], ids[1], ids[2]])
        await until(() =>
            expect(store.getSnapshot().sessions[ids[0]!]!.items).toMatchObject([
                { kind: 'agent', text: `history of ${ids[0]}` },
            ])
        )
        expect(store.getSnapshot().notice).toBeUndefined()
    })

    it('gives a reloaded chat its mode back', async () => {
        const { store, engine } = await started()
        const first = await chat(store)
        await store.setMode('read-only')
        for (let i = 0; i < 4; i++) await chat(store)
        await store.openSession(first)
        expect(store.getSnapshot().sessions[first]!.modes?.currentModeId).toBe('read-only')
        const sets = engine.received.filter(f => f.method === 'session/set_mode')
        expect(sets.at(-1)!.params).toEqual({ sessionId: first, modeId: 'read-only' })
    })

    it('never closes a chat that is running, asked about, queued, in view or beside it', async () => {
        const { store, closed, engine, client } = await started()
        const approvals = attachApprovals(client)
        const running = await chat(store, 'hold')
        const asked = await chat(store)
        engine.send({
            id: 'ask-1',
            method: 'session/request_permission',
            params: {
                sessionId: asked,
                toolCall: { toolCallId: 't' },
                options: [{ optionId: 'r', name: 'Reject', kind: 'reject_once' }],
            },
        })
        await until(() => expect(approvals.getSnapshot()).toHaveLength(1))
        const queued = await chat(store)
        store.outbox.book.update(queued, d => ({
            ...d,
            queue: [{ id: 'q', text: 'later', images: [], files: [], mentions: [], pastes: [] }],
        }))
        const beside = await chat(store)
        store.setAlsoVisible(beside)
        store.newChatIn('/w')
        expect(await store.send('one more')).toBe(false)
        expect(closed()).toEqual([])
        expect(store.getSnapshot().notice).toBe(BUSY_WORDS)
        expect(store.getSnapshot().activeId).toBeUndefined()
        expect([running, asked, queued, beside].every(id => store.getSnapshot().sessions[id])).toBe(
            true
        )
        approvals.denyAll()
    })

    it('stays on the chat in view when the chosen one cannot be opened', async () => {
        const { store, engine, client } = await started()
        const first = await chat(store)
        const rest = []
        for (let i = 0; i < 4; i++) rest.push(await chat(store))
        const asker = questionsFor(client)
        for (const id of rest) {
            store.outbox.book.update(id, d => ({
                ...d,
                queue: [
                    { id: 'q', text: 'later', images: [], files: [], mentions: [], pastes: [] },
                ],
            }))
        }
        const inView = store.getSnapshot().activeId
        await store.openSession(first)
        expect(store.getSnapshot().activeId).toBe(inView)
        expect(store.getSnapshot().notice).toBe(BUSY_WORDS)
        expect(store.getSnapshot().sessions[first]!.items.length).toBeGreaterThan(0)
        expect(engine.count('session/load')).toBeLessThanOrEqual(1)
        expect(asker.getSnapshot()).toEqual([])
    })

    it('keeps a chat with a running worker or background command', async () => {
        const { store, closed, engine } = await started()
        const withWorker = await chat(store)
        engine.send({
            method: '_saya/childSession',
            params: {
                parentSessionId: withWorker,
                childSessionId: 'w1',
                title: 'w',
                status: 'running',
            },
        })
        await until(() => expect(store.getSnapshot().children['w1']).toBeDefined())
        const others = []
        for (let i = 0; i < 4; i++) others.push(await chat(store))
        expect(closed()).toEqual([others[0]])
    })

    it('learns the limit from the refusal: closes one and tries once more', async () => {
        const { store, closed, engine } = await started(2)
        const a = await chat(store)
        await chat(store)
        const c = await chat(store)
        expect(closed()).toEqual([a])
        expect(store.getSnapshot().activeId).toBe(c)
        expect(engine.count('session/new')).toBe(4)
        expect(store.getSnapshot().notice).toBeUndefined()
    })

    it('never gives a reloaded chat bypass back', async () => {
        const { store, engine } = await started()
        const first = await chat(store)
        store.dispatch(first, {
            type: 'opened',
            cwd: '/w',
            modes: {
                currentModeId: 'bypass',
                availableModes: [...ALL, { id: 'bypass', name: 'Bypass', dangerous: true }],
            },
            configOptions: [],
        })
        for (let i = 0; i < 4; i++) await chat(store)
        await store.openSession(first)
        expect(engine.count('session/set_mode')).toBe(0)
        expect(store.getSnapshot().sessions[first]!.modes?.currentModeId).toBe('ask')
    })

    it('gives a reloaded chat its model and effort back', async () => {
        const { store, engine } = await started()
        const option = (id: string, currentValue: string) => ({
            id,
            name: id,
            type: 'select' as const,
            currentValue,
            options: ['small', 'large'].map(value => ({ value, name: value })),
        })
        const first = await chat(store)
        store.dispatch(first, {
            type: 'opened',
            cwd: '/w',
            modes: { currentModeId: 'ask', availableModes: ALL },
            configOptions: [option('model', 'large'), option('effort', 'large')],
        })
        for (let i = 0; i < 4; i++) await chat(store)
        engine.on('session/load', () => ({
            configOptions: [option('model', 'small'), option('effort', 'small')],
        }))
        engine.on('session/set_config_option', () => ({
            configOptions: [option('model', 'large'), option('effort', 'large')],
        }))
        await store.openSession(first)
        const sets = engine.received.filter(f => f.method === 'session/set_config_option')
        expect(sets[0]!.params).toMatchObject({ sessionId: first, value: 'large' })
        expect(store.getSnapshot().sessions[first]!.configOptions).toMatchObject([
            { currentValue: 'large' },
            { currentValue: 'large' },
        ])
    })
})
