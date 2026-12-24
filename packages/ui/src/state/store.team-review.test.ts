import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'

const V2 = { version: 2, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 }
const worker = {
    id: 'c1',
    label: 'backend',
    skills: [],
    allowWrite: true,
    background: true,
    status: 'done',
    files: ['a.ts'],
    hasChanges: true,
}

async function started() {
    const ctx = fakeSetup()
    ctx.engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: {
            ...INIT.agentCapabilities,
            _meta: { saya: { childSessions: { maxChildren: 64 }, team: V2 } },
        },
    }))
    const store = make(ctx.client)
    await begin(store)
    ctx.engine.update('s1', {
        sessionUpdate: 'session_info_update',
        _meta: { saya: { team: { worker } } },
    })
    await until(() => expect(store.getSnapshot().children['c1']?.hasChanges).toBe(true))
    return { ...ctx, store }
}

describe('SayaStore: review and apply', () => {
    it("reads a worker's review from the engine", async () => {
        const { store, engine } = await started()
        engine.on('_saya/team/review', () => ({
            files: [{ path: 'a.ts', added: 2, removed: 1 }],
            diff: '@@ -1 +1 @@',
            truncated: false,
        }))
        await expect(store.teamReview('s1', 'c1')).resolves.toMatchObject({
            files: [{ path: 'a.ts', added: 2, removed: 1 }],
            truncated: false,
        })
        expect(engine.received.find(f => f.method === '_saya/team/review')?.params).toMatchObject({
            sessionId: 's1',
            workerId: 'c1',
        })
    })

    it('marks the worker as having no changes once they are applied', async () => {
        const { store, engine } = await started()
        engine.on('_saya/team/apply', () => ({ applied: true, files: ['a.ts'] }))
        await expect(store.teamApply('s1', 'c1')).resolves.toEqual({
            applied: true,
            files: ['a.ts'],
        })
        expect(store.getSnapshot().children['c1']?.hasChanges).toBe(false)
        expect(engine.received.find(f => f.method === '_saya/team/apply')?.params).toMatchObject({
            sessionId: 's1',
            workerId: 'c1',
        })
    })

    it('keeps the changes when the engine refuses, and passes the sentence on', async () => {
        const { store, engine } = await started()
        engine.on('_saya/team/apply', () => {
            throw { code: -32002, message: 'The worker is still running.' }
        })
        await expect(store.teamApply('s1', 'c1')).rejects.toThrow('The worker is still running.')
        expect(store.getSnapshot().children['c1']?.hasChanges).toBe(true)
    })

    it('keeps the changes of a worker the person stopped', async () => {
        const { store, engine } = await started()
        engine.on('_saya/team/control', () => ({ status: 'cancelled' }))
        await store.teamControl('s1', 'c1', 'cancel')
        expect(store.getSnapshot().children['c1']).toMatchObject({
            status: 'cancelled',
            hasChanges: true,
        })
    })
})
