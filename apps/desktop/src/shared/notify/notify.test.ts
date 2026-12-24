import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
const isPermissionGranted = vi.fn()
const requestPermission = vi.fn()
const listen = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
vi.mock('@tauri-apps/plugin-notification', () => ({
    isPermissionGranted: () => isPermissionGranted(),
    requestPermission: () => requestPermission(),
}))
vi.mock('@tauri-apps/api/event', () => ({ listen: (...a: unknown[]) => listen(...a) }))

const { createNotifier, EVENT_NOTIFICATION_OPEN } = await import('./notify')

const note = { title: 'Fix the table', body: 'site · Finished', sessionId: 's1' }
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
    for (const fn of [invoke, isPermissionGranted, requestPermission, listen]) fn.mockReset()
    invoke.mockResolvedValue(undefined)
})

describe('createNotifier', () => {
    it('asks the shell to show it, with the chat id, when permission is already granted', async () => {
        isPermissionGranted.mockResolvedValue(true)
        createNotifier().notify?.(note)
        await settle()
        expect(requestPermission).not.toHaveBeenCalled()
        expect(invoke).toHaveBeenCalledWith('notify_chat', {
            title: 'Fix the table',
            body: 'site · Finished',
            sessionId: 's1',
        })
    })

    it('asks once, and stays quiet when the user declines', async () => {
        isPermissionGranted.mockResolvedValue(false)
        requestPermission.mockResolvedValue('denied')
        const notifier = createNotifier()
        notifier.notify?.(note)
        notifier.notify?.(note)
        await settle()
        expect(requestPermission).toHaveBeenCalledTimes(1)
        expect(invoke).not.toHaveBeenCalledWith('notify_chat', expect.anything())
    })

    it('does not fail the app when the permission check itself fails', async () => {
        isPermissionGranted.mockRejectedValue(new Error('no plugin'))
        createNotifier().notify?.(note)
        await settle()
        expect(invoke).not.toHaveBeenCalledWith('notify_chat', expect.anything())
    })

    it('sets the badge through the shell command, and ignores a platform without one', async () => {
        const notifier = createNotifier()
        notifier.setBadge?.(3)
        expect(invoke).toHaveBeenCalledWith('app_set_badge', { count: 3 })
        invoke.mockRejectedValue(new Error('unsupported'))
        expect(() => notifier.setBadge?.(0)).not.toThrow()
    })

    it('opens exactly the chat the clicked notification carried, however long ago it was shown', async () => {
        let fire: ((event: { payload: unknown }) => void) | undefined
        const unlisten = vi.fn()
        listen.mockImplementation(async (_name: string, handler: typeof fire) => {
            fire = handler
            return unlisten
        })
        const opened = vi.fn()
        const stop = createNotifier().onNotificationOpen?.(opened)
        await settle()
        expect(listen).toHaveBeenCalledWith(EVENT_NOTIFICATION_OPEN, expect.any(Function))
        fire?.({ payload: 'chat-42' })
        expect(opened).toHaveBeenCalledWith('chat-42')
        // A focus event alone is not a click: no guessing from the window coming forward.
        window.dispatchEvent(new Event('focus'))
        expect(opened).toHaveBeenCalledTimes(1)
        stop?.()
        await settle()
        expect(unlisten).toHaveBeenCalled()
    })

    it('ignores a payload that is not a chat id', async () => {
        let fire: ((event: { payload: unknown }) => void) | undefined
        listen.mockImplementation(async (_name: string, handler: typeof fire) => {
            fire = handler
            return vi.fn()
        })
        const opened = vi.fn()
        createNotifier().onNotificationOpen?.(opened)
        await settle()
        for (const payload of [undefined, 7, '', 'x'.repeat(300), { id: 's1' }]) fire?.({ payload })
        expect(opened).not.toHaveBeenCalled()
    })

    it('stops listening even when it is stopped before the listener is ready', async () => {
        const unlisten = vi.fn()
        listen.mockImplementation(async () => unlisten)
        createNotifier().onNotificationOpen?.(vi.fn())?.()
        await settle()
        expect(unlisten).toHaveBeenCalledTimes(1)
    })
})
