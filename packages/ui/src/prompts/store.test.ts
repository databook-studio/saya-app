import { describe, expect, it, vi } from 'vitest'
import { PromptStore } from './store'

const saved = { prompts: [{ id: 'a', name: 'A', text: 'one' }] }

describe('PromptStore', () => {
    it('loads, adds, edits and removes, writing the whole list', async () => {
        const host = { load: vi.fn(async () => saved), save: vi.fn(async () => undefined) }
        const store = new PromptStore(host)
        await store.hydrate()
        expect(store.put({ name: 'B', text: 'two' })).toBeUndefined()
        const added = store.getSnapshot().prompts[1]!
        expect(store.put({ name: 'B', text: 'three' }, added.id)).toBeUndefined()
        store.remove('a')
        await store.flush()
        expect(host.save).toHaveBeenLastCalledWith({
            prompts: [{ id: added.id, name: 'B', text: 'three' }],
        })
    })

    it('never writes over a file it could not read', async () => {
        const host = {
            load: vi.fn(async () => {
                throw new Error('too large')
            }),
            save: vi.fn(async () => undefined),
        }
        const store = new PromptStore(host)
        vi.spyOn(console, 'warn').mockImplementation(() => undefined)
        await store.hydrate()
        expect(store.getSnapshot().broken).toBe(true)
        expect(store.put({ name: 'B', text: 'two' })).toMatch(/could not be read/)
        store.remove('a')
        await store.flush()
        expect(host.save).not.toHaveBeenCalled()
    })
})
