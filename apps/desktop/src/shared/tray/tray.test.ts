import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
const listen = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
vi.mock('@tauri-apps/api/event', () => ({ listen: (...a: unknown[]) => listen(...a) }))

const { createTray, EVENT_TRAY, appAbout } = await import('./tray')
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined)
    listen.mockReset()
})

describe('createTray', () => {
    it('sends the state and the visibility through the shell commands', () => {
        const tray = createTray()
        tray.setState('needs_you')
        tray.setVisible(false)
        expect(invoke).toHaveBeenCalledWith('tray_set_state', { state: 'needs_you' })
        expect(invoke).toHaveBeenCalledWith('tray_set_visible', { visible: false })
    })

    it('does not fail the app when the platform has no tray', () => {
        invoke.mockRejectedValue(new Error('unsupported'))
        expect(() => createTray().setState('idle')).not.toThrow()
    })

    it('passes on only the two known menu actions', async () => {
        let fire: ((event: { payload: unknown }) => void) | undefined
        const unlisten = vi.fn()
        listen.mockImplementation(async (name: string, handler: typeof fire) => {
            expect(name).toBe(EVENT_TRAY)
            fire = handler
            return unlisten
        })
        const handler = vi.fn()
        const off = createTray().onAction(handler)
        await settle()
        for (const payload of ['new-chat', 'stop-all', 'quit', 3, null, 'new-chat\n'])
            fire?.({ payload })
        expect(handler.mock.calls).toEqual([['new-chat'], ['stop-all']])
        off()
        expect(unlisten).toHaveBeenCalledTimes(1)
    })

    it('stops listening even when stopped before the listener is ready', async () => {
        const unlisten = vi.fn()
        listen.mockResolvedValue(unlisten)
        createTray().onAction(vi.fn())()
        await settle()
        expect(unlisten).toHaveBeenCalledTimes(1)
    })
})

describe('appAbout', () => {
    it('reads the app and engine facts from the shell and maps them to the page shape', async () => {
        invoke.mockResolvedValueOnce({
            app_version: '0.1.0',
            engine_version: '0.5.8',
            engine_commit: 'b0876d26',
            build: 'release',
        })
        await expect(appAbout.info()).resolves.toEqual({
            appVersion: '0.1.0',
            engineVersion: '0.5.8',
            engineCommit: 'b0876d26',
            build: 'release',
        })
        expect(invoke).toHaveBeenCalledWith('app_about')
    })

    it('leaves out an engine the build does not name', async () => {
        invoke.mockResolvedValueOnce({
            app_version: '0.1.0',
            engine_version: null,
            engine_commit: null,
            build: 'debug',
        })
        await expect(appAbout.info()).resolves.toEqual({ appVersion: '0.1.0', build: 'debug' })
    })

    it('hands over the third-party notices that ship with the app', async () => {
        await expect(appAbout.notices?.()).resolves.toContain('Third-party notices')
    })
})
