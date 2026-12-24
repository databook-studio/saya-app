import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT, SILENT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

const meta = {
    forkSession: { messageIds: 'msg-<n>' },
    rewind: { scopes: ['conversation', 'files', 'both'] },
}
const withHistory = {
    ...INIT,
    agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya: meta } },
}

/** A fake engine that records two turns and can fork and rewind them. */
function setup() {
    const ctx = fakeSetup()
    const { engine } = ctx
    engine.on('initialize', () => withHistory)
    let turn = 0
    engine.on('session/prompt', p => {
        const sessionId = p.sessionId as string
        engine.chunk(sessionId, `answer ${++turn}`)
        return { stopReason: 'end_turn', _meta: { saya: { messageId: `msg-${turn}` } } }
    })
    const history = (id: string, upto: number) => {
        for (let n = 1; n <= upto; n++) {
            const _meta = { saya: { messageId: `msg-${n}` } }
            engine.update(id, {
                sessionUpdate: 'user_message_chunk',
                content: { type: 'text', text: `question ${n}` },
                _meta,
            })
            engine.update(id, {
                sessionUpdate: 'agent_message_chunk',
                content: { type: 'text', text: `answer ${n}` },
                _meta,
            })
        }
    }
    engine.on('session/close', () => ({}))
    return { ...ctx, history }
}

describe('SayaStore: fork and rewind', () => {
    it('offers them only when the engine advertised them', async () => {
        const plain = make(fakeSetup().client)
        await plain.start('/w')
        expect(plain.getSnapshot().features.fork).toBeUndefined()
        expect(plain.getSnapshot().features.rewind).toBeUndefined()
        const { client } = setup()
        const store = make(client)
        await store.start('/w')
        expect(store.getSnapshot().features.fork).toBe(true)
        expect(store.getSnapshot().features.rewind).toEqual(['conversation', 'files', 'both'])
    })

    it('keeps the ids the engine gave a prompt', async () => {
        const { client } = setup()
        const store = make(client)
        await begin(store)
        await store.send('question 1')
        expect(store.active()!.items).toMatchObject([
            { kind: 'user', messageId: 'msg-1' },
            { kind: 'agent', messageId: 'msg-1' },
        ])
    })

    it('a dry run asks the engine and changes nothing here', async () => {
        const { client, engine } = setup()
        engine.on('_saya/rewind', () => ({
            dryRun: true,
            turnsRemoved: 1,
            files: ['out.txt'],
            skipped: [],
        }))
        const store = make(client)
        await begin(store)
        await store.send('question 1')
        const before = store.active()!.items
        const result = await store.rewind('msg-1', 'both', true)
        expect(result).toEqual({ dryRun: true, turnsRemoved: 1, files: ['out.txt'], skipped: [] })
        expect(engine.received.find(f => f.method === '_saya/rewind')?.params).toEqual({
            sessionId: 's1',
            messageId: 'msg-1',
            scope: 'both',
            dryRun: true,
        })
        expect(engine.count('session/close')).toBe(0)
        expect(store.active()!.items).toBe(before)
    })

    it('rewinding the conversation reloads the transcript from the engine', async () => {
        const { client, engine, history } = setup()
        engine.on('_saya/rewind', () => ({
            dryRun: false,
            turnsRemoved: 1,
            files: [],
            skipped: [],
        }))
        engine.on('session/load', p => {
            const id = p.sessionId as string
            history(id, 1)
            return { modes: undefined, configOptions: [] }
        })
        const store = make(client)
        await begin(store)
        await store.send('question 1')
        await store.send('question 2')
        await store.rewind('msg-1', 'conversation', false)
        expect(engine.count('session/close')).toBe(1)
        expect(engine.count('session/load')).toBe(1)
        await until(() => expect(store.active()!.items).toHaveLength(2))
        expect(store.active()!.items.map(i => (i.kind === 'user' ? i.text : ''))).toEqual([
            'question 1',
            '',
        ])
        expect(store.active()!.sessionId).toBe('s1')
    })

    it('rewinding only the files leaves the transcript alone', async () => {
        const { client, engine } = setup()
        engine.on('_saya/rewind', () => ({
            dryRun: false,
            turnsRemoved: 0,
            files: ['out.txt'],
            skipped: [],
        }))
        const store = make(client)
        await begin(store)
        await store.send('question 1')
        await store.rewind('msg-1', 'files', false)
        expect(engine.count('session/close')).toBe(0)
        expect(engine.count('session/load')).toBe(0)
    })

    it('says why the engine refused, and does not reload', async () => {
        const { client, engine } = setup()
        engine.on('_saya/rewind', () => {
            throw { code: -32603, message: 'that message came before this session’s current run' }
        })
        const store = make(client)
        await begin(store)
        await store.send('question 1')
        await expect(store.rewind('msg-1', 'files', true)).rejects.toThrow(/before this session/)
        expect(engine.count('session/close')).toBe(0)
    })

    it('refuses while a turn is running, without asking the engine', async () => {
        const { client, engine } = setup()
        engine.on('session/prompt', () => SILENT)
        const store = make(client)
        await begin(store)
        void store.send('question 1')
        await until(() => expect(store.active()!.turn.status).toBe('running'))
        await expect(store.rewind('msg-1', 'both', true)).rejects.toThrow(/running/)
        expect(engine.count('_saya/rewind')).toBe(0)
    })

    it('forks into a new chat in the same folder, titled after the parent, and keeps the original', async () => {
        const { client, engine, history } = setup()
        engine.on('_saya/forkSession', () => ({ sessionId: 'fork-1', configOptions: [] }))
        engine.on('session/load', p => {
            history(p.sessionId as string, 1)
            return { modes: undefined, configOptions: [] }
        })
        const store = make(client)
        await begin(store, '/work/notes')
        await store.send('question 1')
        await store.send('question 2')
        const ok = await store.fork('msg-1', 'Notes chat')
        expect(ok).toBe(true)
        expect(engine.received.find(f => f.method === '_saya/forkSession')?.params).toEqual({
            sessionId: 's1',
            messageId: 'msg-1',
        })
        const loaded = engine.received.find(f => f.method === 'session/load')
        expect(loaded?.params).toMatchObject({ sessionId: 'fork-1', cwd: '/work/notes' })
        await until(() => expect(store.getSnapshot().sessions['fork-1']?.items).toHaveLength(2))
        const state = store.getSnapshot()
        expect(state.activeId).toBe('fork-1')
        expect(state.sessions['fork-1']!.title).toBe('Notes chat (fork)')
        expect(state.sessions['s1']!.items).toHaveLength(4)
    })

    it('a title from the engine replaces the temporary one', async () => {
        const { client, engine, history } = setup()
        engine.on('_saya/forkSession', () => ({ sessionId: 'fork-1', configOptions: [] }))
        engine.on('session/load', p => {
            history(p.sessionId as string, 1)
            return { modes: undefined, configOptions: [] }
        })
        const store = make(client)
        await begin(store)
        await store.send('question 1')
        await store.fork('msg-1', 'Chat')
        engine.update('fork-1', { sessionUpdate: 'session_info_update', title: 'Engine title' })
        await until(() =>
            expect(store.getSnapshot().sessions['fork-1']!.title).toBe('Engine title')
        )
    })

    it('a refused fork leaves the chat where it was and says so', async () => {
        const { client, engine } = setup()
        engine.on('_saya/forkSession', () => {
            throw { code: -32001, message: 'a prompt is already running on this session' }
        })
        const store = make(client)
        await begin(store)
        await store.send('question 1')
        expect(await store.fork('msg-1', 'Chat')).toBe(false)
        expect(store.getSnapshot().activeId).toBe('s1')
        expect(store.getSnapshot().notice).toMatch(/already running/)
    })
})
