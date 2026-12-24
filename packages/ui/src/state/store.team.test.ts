import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

const advertising = (team?: object) => ({
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: { saya: { childSessions: { maxChildren: 64 }, ...(team ? { team } : {}) } },
    },
})
const V1 = { version: 1, maxBackground: 3 }
const V2 = { version: 2, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 }

const worker = (over: Record<string, unknown> = {}) => ({
    id: 'c1',
    label: 'backend',
    profile: 'fast',
    provider: 'openai',
    model: 'gpt-x-mini',
    skills: ['review'],
    allowWrite: true,
    background: true,
    status: 'running',
    step: 'Reading a.ts',
    files: [],
    elapsedMs: 1000,
    ...over,
})

const info = (team: unknown) => ({
    sessionUpdate: 'session_info_update',
    _meta: { saya: { team } },
})

async function started(team?: object) {
    const ctx = fakeSetup()
    ctx.engine.on('initialize', () => advertising(team))
    const store = make(ctx.client)
    await begin(store)
    return { ...ctx, store }
}

describe('SayaStore: the team feature', () => {
    it('is off unless the engine advertises a team', async () => {
        const { store } = await started()
        expect(store.getSnapshot().features.team).toBeUndefined()
    })

    it('carries the version and the message limit', async () => {
        expect((await started(V1)).store.getSnapshot().features.team).toEqual({
            version: 1,
            maxMessageBytes: 2048,
        })
        expect(
            (await started({ ...V2, maxMessageBytes: 1024 })).store.getSnapshot().features.team
        ).toEqual({ version: 2, maxMessageBytes: 1024 })
    })
})

describe('SayaStore: live workers', () => {
    it('shows a worker the engine announced, with how it was composed', async () => {
        const { store, engine } = await started(V1)
        engine.send({
            method: '_saya/childSession',
            params: {
                sessionId: 's1',
                parentSessionId: 's1',
                childSessionId: 'c1',
                title: 'backend',
                status: 'running',
                background: true,
                profile: 'fast',
                provider: 'openai',
                model: 'gpt-x-mini',
            },
        })
        await until(() => expect(store.getSnapshot().children['c1']?.background).toBe(true))
        expect(store.getSnapshot().children['c1']).toMatchObject({ profile: 'fast' })
    })

    it('folds a team update from session_info_update into the worker', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', info({ worker: worker() }))
        await until(() => expect(store.getSnapshot().children['c1']?.step).toBe('Reading a.ts'))
        engine.update('s1', info({ worker: worker({ status: 'waiting_approval', step: 'Edit' }) }))
        await until(() =>
            expect(store.getSnapshot().children['c1']?.status).toBe('waiting_approval')
        )
        expect(store.getSnapshot().children['c1']).toMatchObject({
            parentId: 's1',
            label: 'backend',
        })
    })

    it('reads the workers of a chat from the engine when version 2 is advertised', async () => {
        const { store, engine } = await started(V2)
        engine.on('_saya/team/list', () => ({ workers: [worker({ status: 'done' })] }))
        await store.refreshTeam('s1')
        expect(store.getSnapshot().children['c1']).toMatchObject({ status: 'done', parentId: 's1' })
    })

    it('asks for nothing at version 1', async () => {
        const { store, engine } = await started(V1)
        await store.refreshTeam('s1')
        expect(engine.count('_saya/team/list')).toBe(0)
    })

    it('keeps what it had when the list cannot be read', async () => {
        const { store, engine } = await started(V2)
        engine.on('_saya/team/list', () => {
            throw { code: -32603, message: 'boom' }
        })
        await store.refreshTeam('s1')
        expect(store.getSnapshot().notice).toBeUndefined()
    })
})

describe('SayaStore: talking to a worker', () => {
    it('sends the person words to a worker', async () => {
        const { store, engine } = await started(V2)
        engine.on('_saya/team/send', () => ({ queued: true }))
        await store.teamSend('s1', 'c1', 'use the v2 api')
        expect(engine.received.find(f => f.method === '_saya/team/send')?.params).toEqual({
            sessionId: 's1',
            workerId: 'c1',
            text: 'use the v2 api',
        })
    })

    it('passes the engine refusal on to the caller, not into a banner', async () => {
        const { store, engine } = await started(V2)
        engine.on('_saya/team/send', () => {
            throw { code: -32002, message: 'That worker has finished.' }
        })
        await expect(store.teamSend('s1', 'c1', 'x')).rejects.toThrow('That worker has finished.')
        expect(store.getSnapshot().notice).toBeUndefined()
    })

    it('shows the status a pause or resume returned', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', info({ worker: worker() }))
        await until(() => expect(store.getSnapshot().children['c1']).toBeDefined())
        engine.on('_saya/team/control', () => ({ status: 'paused' }))
        await store.teamControl('s1', 'c1', 'pause')
        expect(store.getSnapshot().children['c1']?.status).toBe('paused')
    })

    it('keeps the step line of a worker whose status a control changed', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', info({ worker: worker({ step: 'write made.txt' }) }))
        await until(() => expect(store.getSnapshot().children['c1']).toBeDefined())
        engine.on('_saya/team/control', () => ({ status: 'paused' }))
        await store.teamControl('s1', 'c1', 'pause')
        expect(store.getSnapshot().children['c1']).toMatchObject({
            status: 'paused',
            step: 'write made.txt',
            profile: 'fast',
        })
    })

    it('does not let a control result overwrite a newer update', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', info({ worker: worker({ seq: 4 }) }))
        await until(() => expect(store.getSnapshot().children['c1']?.seq).toBe(4))
        engine.on('_saya/team/control', () => {
            engine.update('s1', info({ worker: worker({ seq: 5, status: 'paused' }) }))
            return { status: 'running' }
        })
        await store.teamControl('s1', 'c1', 'pause')
        await until(() => expect(store.getSnapshot().children['c1']?.status).toBe('paused'))
        expect(store.getSnapshot().children['c1']?.status).toBe('paused')
    })

    it('drops a late update with a lower seq', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', info({ worker: worker({ seq: 9, status: 'paused' }) }))
        await until(() => expect(store.getSnapshot().children['c1']?.seq).toBe(9))
        engine.update('s1', info({ worker: worker({ seq: 8, status: 'running' }) }))
        engine.update('s1', info({ worker: worker({ seq: 10, step: 'later' }) }))
        await until(() => expect(store.getSnapshot().children['c1']?.step).toBe('later'))
        expect(store.getSnapshot().children['c1']?.seq).toBe(10)
    })

    it('ignores a status it does not know', async () => {
        const { store, engine } = await started(V2)
        engine.update('s1', info({ worker: worker() }))
        await until(() => expect(store.getSnapshot().children['c1']).toBeDefined())
        engine.on('_saya/team/control', () => ({ status: 'banana' }))
        await store.teamControl('s1', 'c1', 'cancel')
        expect(store.getSnapshot().children['c1']?.status).toBe('running')
    })
})

describe('SayaStore: cancelling a turn', () => {
    it('leaves background workers running: only the turn is cancelled', async () => {
        const { store, engine } = await started(V1)
        engine.on('session/prompt', () => {
            engine.send({
                method: '_saya/childSession',
                params: {
                    sessionId: 's1',
                    parentSessionId: 's1',
                    childSessionId: 'c1',
                    title: 'backend',
                    status: 'running',
                    background: true,
                },
            })
            engine.send({
                method: '_saya/childSession',
                params: {
                    sessionId: 's1',
                    parentSessionId: 's1',
                    childSessionId: 'c2',
                    title: 'foreground',
                    status: 'running',
                    background: false,
                },
            })
            return { stopReason: 'cancelled' }
        })
        await store.send('go')
        expect(store.getSnapshot().children['c1']?.status).toBe('running')
        expect(store.getSnapshot().children['c2']?.status).toBe('cancelled')
    })
})
