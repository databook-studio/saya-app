import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invoke(...args) }))

const { appStore } = await import('./app-data')

beforeEach(() => invoke.mockReset())

describe('appStore', () => {
    it('loads the saved text as parsed JSON, and nothing before the first save', async () => {
        const store = appStore<{ a: number }>('chat-meta')
        invoke.mockResolvedValueOnce('{"a":1}')
        await expect(store.load()).resolves.toEqual({ a: 1 })
        invoke.mockResolvedValueOnce(null)
        await expect(store.load()).resolves.toBeUndefined()
        expect(invoke).toHaveBeenCalledWith('app_store_load', { name: 'chat-meta' })
    })

    it('saves the whole value as one JSON string under its fixed name', async () => {
        invoke.mockResolvedValue(undefined)
        await appStore('app-state').save({ recent: ['/a'], lastSessionId: 's1' })
        expect(invoke).toHaveBeenCalledWith('app_store_save', {
            name: 'app-state',
            json: '{"recent":["/a"],"lastSessionId":"s1"}',
        })
    })

    it('lets a damaged file surface as an error for the caller to handle', async () => {
        invoke.mockResolvedValueOnce('{not json')
        await expect(appStore('chat-meta').load()).rejects.toThrow()
    })
})
