import { describe, expect, it, vi } from 'vitest'
import { historyEngine, saved } from '../../test/history-engine'
import { SayaStore } from './store'

async function started(
    records = saved(7),
    options: Parameters<typeof historyEngine>[1] = { pageSize: 3 }
) {
    const made = historyEngine(records, options)
    const store = new SayaStore(made.client)
    await store.start('/work/notes')
    const ids = () => {
        const { list } = store.getSnapshot()
        return list.status === 'ready' ? list.items.map(i => i.sessionId) : []
    }
    const more = () => {
        const { list } = store.getSnapshot()
        return list.status === 'ready' && list.nextCursor !== undefined
    }
    return { ...made, store, ids, more }
}

describe('SayaStore: older chats', () => {
    it('reads the newest page, then more when asked, then all of them', async () => {
        const { store, ids, more, engine } = await started()
        expect(ids()).toEqual(['c1', 'c2', 'c3'])
        await Promise.all([store.loadOlder(), store.loadOlder()])
        expect(ids()).toEqual(['c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
        expect(engine.count('session/list')).toBe(2)
        await store.loadEveryChat()
        expect(ids()).toHaveLength(7)
        expect(more()).toBe(false)
    })

    it('paints the list once when it reads all of them', async () => {
        const { store, ids } = await started(saved(20))
        const seen = new Set<unknown>()
        const stop = store.subscribe(() => seen.add(store.getSnapshot().list))
        await store.loadEveryChat()
        stop()
        expect(ids()).toHaveLength(20)
        expect(seen.size).toBe(1)
    })

    it('keeps the older pages when the newest is read again', async () => {
        const { store, ids, records } = await started()
        await store.loadOlder()
        records.unshift({ ...saved(1)[0]!, sessionId: 'fresh' })
        await store.refreshList()
        expect(ids()).toEqual(['fresh', 'c1', 'c2', 'c3', 'c4', 'c5', 'c6'])
        await store.loadOlder()
        expect(new Set(ids()).size).toBe(ids().length)
        expect(ids()).toContain('c7')
    })

    it('finds every chat of a folder, however many pages that takes', async () => {
        const { store } = await started(saved(7))
        expect((await store.chatsIn('/work/notes')).map(c => c.sessionId)).toHaveLength(7)
    })

    it('will not guess who uses a folder when the pages never end', async () => {
        const { store, engine } = await started()
        engine.on('session/list', () => ({ sessions: [], nextCursor: 'again' }))
        await expect(store.chatsIn('/work/notes')).rejects.toThrow()
    })
})

describe('SayaStore: deleting a chat', () => {
    it('drops it here only once the engine has', async () => {
        const { store, ids, engine } = await started()
        await store.openSession('c2')
        expect(await store.deleteSession('c2')).toBe('deleted')
        expect(engine.count('session/delete')).toBe(1)
        expect(ids()).toEqual(['c1', 'c3'])
        expect(store.getSnapshot().sessions['c2']).toBeUndefined()
        expect(store.getSnapshot().activeId).toBeUndefined()
        // A late update must not bring it back.
        engine.chunk('c2', 'late')
        await new Promise(r => setTimeout(r, 0))
        expect(store.getSnapshot().sessions['c2']).toBeUndefined()
    })

    it('says why the engine refused and keeps the chat, until forced', async () => {
        const { store, ids, refusals } = await started()
        await store.openSession('c1')
        refusals.set('c1', 'running')
        refusals.set('c2', 'unappliedChanges')
        expect(await store.deleteSession('c1')).toBe('running')
        expect(await store.deleteSession('c2')).toBe('unappliedChanges')
        expect(ids()).toEqual(['c1', 'c2', 'c3'])
        expect(await store.deleteSession('c1', true)).toBe('deleted')
        expect(await store.deleteSession('c2', true)).toBe('deleted')
        expect(ids()).toEqual(['c3'])
        expect(store.getSnapshot().activeId).toBeUndefined()
    })

    it('says so when a chat is at work somewhere it cannot be stopped from', async () => {
        const { store, ids, refusals } = await started()
        refusals.set('c1', 'running')
        expect(await store.deleteSession('c1', true)).toBe('failed')
        expect(store.getSnapshot().notice).toBe(
            'This chat was not deleted, and nothing in it was lost. The engine still says ' +
                'something is running in it.'
        )
        expect(ids()).toContain('c1')
    })

    it('keeps a chat whose delete did not finish, and says so', async () => {
        const { store, ids, unfinished } = await started()
        await store.openSession('c2')
        unfinished.add('c2')
        expect(await store.deleteSession('c2')).toBe('unfinished')
        expect(store.getSnapshot().notice).toContain('Deleting this chat is not finished.')
        // The engine no longer offers it, and there must still be something to delete again.
        await store.refreshList()
        expect(ids()).toContain('c2')
        unfinished.delete('c2')
        expect(await store.deleteSession('c2')).toBe('deleted')
        await store.refreshList()
        expect(ids()).not.toContain('c2')
    })

    it('keeps the chat listed when the delete fails', async () => {
        const { store, ids, engine } = await started()
        engine.on('session/delete', () => {
            throw new Error('disk')
        })
        const warn = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        expect(await store.deleteSession('c1')).toBe('failed')
        warn.mockRestore()
        expect(ids()).toContain('c1')
        expect(store.getSnapshot().notice).toBeDefined()
    })
})
