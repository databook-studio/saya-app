import { describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke }))

const { appUpdates } = await import('./updates')

describe('appUpdates', () => {
    it('passes on the shell’s answer', async () => {
        invoke.mockResolvedValueOnce({ configured: false, update: null })
        await expect(appUpdates.check()).resolves.toEqual({ configured: false })
        invoke.mockResolvedValueOnce({ configured: true, update: null })
        await expect(appUpdates.check()).resolves.toEqual({ configured: true })
        invoke.mockResolvedValueOnce({
            configured: true,
            update: { version: '0.1.1', notes_url: 'https://saya.databookstudio.com/r/' },
        })
        await expect(appUpdates.check()).resolves.toEqual({
            configured: true,
            offer: { version: '0.1.1', notesUrl: 'https://saya.databookstudio.com/r/' },
        })
        invoke.mockResolvedValueOnce({
            configured: true,
            update: { version: '0.1.1', notes_url: null },
        })
        await expect(appUpdates.check()).resolves.toEqual({
            configured: true,
            offer: { version: '0.1.1' },
        })
        expect(invoke).toHaveBeenLastCalledWith('update_check')
    })

    it('downloads and installs through its two commands, with nothing from the page', async () => {
        invoke.mockResolvedValue(undefined)
        await appUpdates.download()
        expect(invoke).toHaveBeenLastCalledWith('update_download')
        await appUpdates.install()
        expect(invoke).toHaveBeenLastCalledWith('update_install')
    })
})
