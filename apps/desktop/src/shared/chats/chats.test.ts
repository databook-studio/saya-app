import { beforeEach, describe, expect, it, vi } from 'vitest'
import { chatFolders } from './chats'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({
    invoke: (...args: unknown[]) => invoke(...args) as unknown,
}))

describe('the folders of chats without one', () => {
    beforeEach(() => invoke.mockReset())

    it('asks the shell, and names no folder it was not given', async () => {
        invoke.mockResolvedValue('/data/chats')
        expect(await chatFolders.root()).toBe('/data/chats')
        await chatFolders.create()
        await chatFolders.open('/data/chats/a')
        await chatFolders.save('/data/chats/a')
        await chatFolders.remove('/data/chats/a')
        expect(invoke.mock.calls).toEqual([
            ['chats_root'],
            ['chat_folder_create'],
            ['chat_folder_open', { folder: '/data/chats/a' }],
            ['chat_folder_save', { folder: '/data/chats/a' }],
            ['chat_folder_delete', { folder: '/data/chats/a' }],
        ])
    })
})
