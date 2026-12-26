import { describe, expect, it, vi } from 'vitest'
import { ChatMetaStore } from './meta-store'
import { ShellMemoryStore, MAX_RECENT } from './memory-store'

const adapter = (initial: unknown = {}) => {
    const saved: unknown[] = []
    return {
        saved,
        load: vi.fn(async () => initial),
        save: vi.fn(async (value: unknown) => void saved.push(structuredClone(value))),
    }
}

describe('ChatMetaStore', () => {
    it('loads what the host stored and drops anything malformed', async () => {
        const store = new ChatMetaStore(
            adapter({
                a: { title: 'Plan', pinned: true },
                b: { archived: 'yes', title: 7 },
                c: 'nope',
                d: { archived: true },
            })
        )
        await store.hydrate()
        expect(store.getSnapshot()).toEqual({
            a: { title: 'Plan', pinned: true },
            d: { archived: true },
        })
    })

    it('survives a host whose load fails or returns junk', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        const broken = new ChatMetaStore({
            load: () => Promise.reject(new Error('disk')),
            save: async () => undefined,
        })
        await broken.hydrate()
        expect(broken.getSnapshot()).toEqual({})
        const junk = new ChatMetaStore(adapter([1, 2]))
        await junk.hydrate()
        expect(junk.getSnapshot()).toEqual({})
        warn.mockRestore()
    })

    it('renames, pins and archives, and writes the whole record each time', async () => {
        const host = adapter()
        const store = new ChatMetaStore(host)
        await store.hydrate()
        store.rename('a', '  Launch plan  ')
        store.setPinned('a', true)
        store.setArchived('b', true)
        await store.flush()
        expect(host.saved.at(-1)).toEqual({
            a: { title: 'Launch plan', pinned: true },
            b: { archived: true },
        })
    })

    it('removes an entry once nothing is set on it', async () => {
        const store = new ChatMetaStore(adapter())
        store.rename('a', 'x')
        store.rename('a', '   ')
        expect(store.getSnapshot()).toEqual({})
        store.setPinned('a', true)
        store.setPinned('a', false)
        expect(store.getSnapshot()).toEqual({})
    })

    it('bounds titles and the number of entries it keeps', async () => {
        const store = new ChatMetaStore(adapter())
        store.rename('a', 'x'.repeat(500))
        expect(store.getSnapshot()['a']?.title).toHaveLength(120)
        const many = Object.fromEntries(
            Array.from({ length: 2500 }, (_, i) => [`s${i}`, { pinned: true }])
        )
        const loaded = new ChatMetaStore(adapter(many))
        await loaded.hydrate()
        expect(Object.keys(loaded.getSnapshot())).toHaveLength(2000)
    })

    it('keeps a change made before the load finished, and does not overwrite the file early', async () => {
        const host = adapter({ a: { pinned: true } })
        const store = new ChatMetaStore(host)
        store.setArchived('b', true)
        expect(host.save).not.toHaveBeenCalled()
        await store.hydrate()
        await store.flush()
        expect(store.getSnapshot()).toEqual({ a: { pinned: true }, b: { archived: true } })
        expect(host.saved.at(-1)).toEqual({ a: { pinned: true }, b: { archived: true } })
    })

    it('works without a host: in memory only', () => {
        const store = new ChatMetaStore(undefined)
        store.setPinned('a', true)
        expect(store.getSnapshot()).toEqual({ a: { pinned: true } })
    })
})

describe('ShellMemoryStore', () => {
    it('remembers the project of a copy a chat works in, never the copy', async () => {
        const copy = { path: '/copies/a/fix', branch: 'saya/fix', repo: '/work/a' }
        const store = new ShellMemoryStore(adapter())
        store.visit('/work/b')
        store.visit(copy.path)
        store.setCopies(new Map([[copy.path, copy]]))
        expect(store.getSnapshot().recent).toEqual(['/work/a', '/work/b'])
        store.visit('/work/b')
        store.visit(copy.path)
        expect(store.getSnapshot().recent).toEqual(['/work/a', '/work/b'])
        // Saved by an earlier version, read after the copies are known.
        const next = new ShellMemoryStore(adapter({ recent: [copy.path] }))
        next.setCopies(new Map([[copy.path, copy]]))
        await next.hydrate()
        expect(next.getSnapshot().recent).toEqual(['/work/a'])
    })

    it('keeps the ten most recent folders, newest first, without duplicates', async () => {
        const store = new ShellMemoryStore(adapter())
        for (let i = 0; i < 12; i++) store.visit(`/w/${i}`)
        store.visit('/w/5')
        const { recent } = store.getSnapshot()
        expect(recent).toHaveLength(MAX_RECENT)
        expect(recent[0]).toBe('/w/5')
        expect(recent.filter(f => f === '/w/5')).toHaveLength(1)
    })

    it('remembers the last viewed chat and restores both after a restart', async () => {
        const host = adapter()
        const first = new ShellMemoryStore(host)
        await first.hydrate()
        first.visit('/w/notes')
        first.setLast('sess-1')
        await first.flush()
        const second = new ShellMemoryStore(adapter(host.saved.at(-1)))
        await second.hydrate()
        expect(second.getSnapshot()).toEqual({ recent: ['/w/notes'], lastSessionId: 'sess-1' })
    })

    it('ignores malformed stored values', async () => {
        const store = new ShellMemoryStore(
            adapter({ recent: ['/ok', 3, '', '/ok'], lastSessionId: 9 })
        )
        await store.hydrate()
        expect(store.getSnapshot()).toEqual({ recent: ['/ok'], lastSessionId: undefined })
    })
})
