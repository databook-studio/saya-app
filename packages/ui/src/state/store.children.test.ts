import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

const advertising = {
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: {
            saya: {
                childSessions: { maxChildren: 64 },
                jobs: { maxOutputBytes: 65536, maxJobs: 12, maxCommandChars: 200 },
                grants: { maxGrants: 192 },
                mcp: { maxServers: 32, maxErrorChars: 200 },
                sessionDetails: {
                    maxInstructionFiles: 64,
                    maxSkills: 256,
                    maxDescriptionChars: 200,
                },
            },
        },
    },
}

const notice = (status: string, extra: Record<string, unknown> = {}) => ({
    method: '_saya/childSession',
    params: {
        sessionId: 's1',
        parentSessionId: 's1',
        childSessionId: 'c1',
        title: 'look around',
        status,
        ...extra,
    },
})

describe('SayaStore: helper chats', () => {
    it('tracks a helper from running to done and keeps its summary', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await begin(store)
        engine.send(notice('running'))
        await until(() => expect(store.getSnapshot().children['c1']?.status).toBe('running'))
        engine.send(notice('done', { summary: 'found nothing' }))
        await until(() => expect(store.getSnapshot().children['c1']?.status).toBe('done'))
        expect(store.getSnapshot().children['c1']).toMatchObject({
            id: 'c1',
            parentId: 's1',
            title: 'look around',
            status: 'done',
            summary: 'found nothing',
        })
        expect(store.getSnapshot().children['c1']?.endedAt).toBeGreaterThan(0)
        expect(Object.keys(store.getSnapshot().children)).toHaveLength(1)
    })

    it('ignores a notice it cannot read', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await begin(store)
        engine.send({ method: '_saya/childSession', params: { status: 'running' } })
        engine.send(notice('running'))
        await until(() => expect(store.getSnapshot().children['c1']).toBeDefined())
        expect(Object.keys(store.getSnapshot().children)).toEqual(['c1'])
    })

    it('shows the helpers of a parent whose turn was cancelled as cancelled', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => {
            engine.send(notice('running'))
            return { stopReason: 'cancelled' }
        })
        const store = make(client)
        await begin(store)
        await store.send('go')
        expect(store.getSnapshot().children['c1']?.status).toBe('cancelled')
    })

    it('does not touch a helper that already finished when the turn is cancelled', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => {
            engine.send(notice('done', { summary: 'ok' }))
            return { stopReason: 'cancelled' }
        })
        const store = make(client)
        await begin(store)
        await store.send('go')
        expect(store.getSnapshot().children['c1']?.status).toBe('done')
    })

    it('opens a helper read-only, in its parent folder, and remembers who started it', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/load', () => ({
            _meta: { saya: { readOnly: true, parentSessionId: 's1' } },
        }))
        const store = make(client)
        await begin(store, '/work')
        engine.send(notice('done', { summary: 'ok' }))
        await until(() => expect(store.getSnapshot().children['c1']).toBeDefined())
        await store.openSession('c1')
        expect(engine.received.find(f => f.method === 'session/load')?.params).toMatchObject({
            sessionId: 'c1',
            cwd: '/work',
        })
        expect(store.getSnapshot().sessions['c1']?.readOnly).toEqual({ parentSessionId: 's1' })
        expect(store.getSnapshot().activeId).toBe('c1')
    })
})

describe('SayaStore: what the engine offers', () => {
    it('turns on the helper, job, rule, MCP and memory features only when advertised', async () => {
        const plain = fakeSetup()
        const off = make(plain.client)
        await off.start('/w')
        expect(off.getSnapshot().features).toMatchObject({
            jobs: false,
            mcp: false,
            grants: false,
            memory: false,
        })
        const on = fakeSetup()
        on.engine.on('initialize', () => advertising)
        const store = make(on.client)
        await store.start('/w')
        expect(store.getSnapshot().features).toMatchObject({
            jobs: true,
            mcp: true,
            grants: true,
            memory: true,
        })
    })
})
