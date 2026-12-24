import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(() => Promise.resolve(() => undefined)) }))
vi.mock('@tauri-apps/plugin-opener', () => ({ openUrl: vi.fn() }))
vi.mock('@tauri-apps/plugin-notification', () => ({
    isPermissionGranted: vi.fn(),
    requestPermission: vi.fn(),
    sendNotification: vi.fn(),
}))

const { createAppHost } = await import('./app-host')

beforeEach(() => invoke.mockReset().mockResolvedValue(null))

describe('createAppHost', () => {
    it('provides the preview, the settings store and the engine facts, and restarts through the app', async () => {
        const restart = vi.fn()
        const host = createAppHost(restart)
        expect(host.preview?.native).toBe(true)
        expect(host.engine).toBeDefined()
        expect(host.about).toBeDefined()
        expect(host.tray).toBeDefined()
        host.engine?.restart()
        expect(restart).toHaveBeenCalledTimes(1)
        await host.settings?.load()
        expect(invoke).toHaveBeenCalledWith('app_store_load', { name: 'settings' })
        await host.drafts?.save({ s1: 'half' })
        expect(invoke).toHaveBeenCalledWith('app_store_save', {
            name: 'drafts',
            json: '{"s1":"half"}',
        })
    })
})
