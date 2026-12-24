import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
const listen = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
vi.mock('@tauri-apps/api/event', () => ({ listen: (...a: unknown[]) => listen(...a) }))

const { preview } = await import('./preview')

beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined)
    listen.mockReset()
})

const area = { x: 1, y: 2, width: 300, height: 400 }

describe('preview adapter', () => {
    it('maps each member to its command with only the documented arguments', async () => {
        await preview.show('http://localhost:3000/', area)
        await preview.show(undefined, area)
        preview.bounds(area)
        preview.hide()
        preview.close()
        preview.step('back')
        preview.step('reload')
        expect(invoke.mock.calls).toEqual([
            ['preview_show', { url: 'http://localhost:3000/', ...area }],
            ['preview_show', { url: null, ...area }],
            ['preview_bounds', area],
            ['preview_hide'],
            ['preview_close'],
            ['preview_step', { action: 'back' }],
            ['preview_step', { action: 'reload' }],
        ])
    })

    it('lets the shell refuse: the rejection reaches the caller', async () => {
        invoke.mockRejectedValueOnce({ kind: 'denied', message: 'No.' })
        await expect(preview.show('http://example.com', area)).rejects.toEqual({
            kind: 'denied',
            message: 'No.',
        })
    })

    it('reports that it paints a real page', () => {
        expect(preview.native).toBe(true)
    })

    it('listens to the navigation and blocked events and stops on request', async () => {
        const off = vi.fn()
        let navigated: ((e: { payload: { url: string } }) => void) | undefined
        listen.mockImplementation((name: string, handler: (e: never) => void) => {
            if (name === 'preview://navigated') navigated = handler as typeof navigated
            return Promise.resolve(off)
        })
        const seen: string[] = []
        const stop = preview.onNavigated(url => seen.push(url))
        await Promise.resolve()
        navigated?.({ payload: { url: 'http://localhost:1/' } })
        expect(seen).toEqual(['http://localhost:1/'])
        stop()
        await Promise.resolve()
        expect(off).toHaveBeenCalled()
        expect(listen.mock.calls[0]![0]).toBe('preview://navigated')
    })
})
