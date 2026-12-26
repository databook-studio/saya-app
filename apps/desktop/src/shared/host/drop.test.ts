import { beforeEach, describe, expect, it, vi } from 'vitest'

type Payload =
    | { type: 'enter'; paths: string[]; position: { x: number; y: number } }
    | { type: 'drop'; paths: string[]; position: { x: number; y: number } }
    | { type: 'leave' }

const invoke = vi.fn()
let emit: ((event: { payload: Payload }) => void) | undefined
const unlisten = vi.fn()
const onDragDropEvent = vi.fn(async (handler: typeof emit) => {
    emit = handler
    return unlisten
})
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
// The window, not the webview: with the preview's webview in the window the shell sends a
// drop to the window's listeners only.
vi.mock('@tauri-apps/api/window', () => ({
    getCurrentWindow: () => ({ onDragDropEvent: (h: typeof emit) => onDragDropEvent(h) }),
}))

const { onFilesDropped, resolveDropped } = await import('./drop')
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
    invoke.mockReset()
    unlisten.mockReset()
    emit = undefined
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
})

describe('dropped files', () => {
    it('hands a drop over with its paths and a position in CSS pixels', async () => {
        const handler = vi.fn()
        onFilesDropped(handler)
        await settle()
        emit?.({ payload: { type: 'enter', paths: ['/a'], position: { x: 0, y: 0 } } })
        emit?.({ payload: { type: 'leave' } })
        expect(handler).not.toHaveBeenCalled()
        emit?.({
            payload: { type: 'drop', paths: ['/w/a.txt', '/w/b'], position: { x: 400, y: 900 } },
        })
        expect(handler).toHaveBeenCalledWith({ paths: ['/w/a.txt', '/w/b'], x: 200, y: 450 })
    })

    it('drops nothing malformed and nothing over the path limit', async () => {
        const handler = vi.fn()
        onFilesDropped(handler)
        await settle()
        emit?.({ payload: { type: 'drop', paths: [], position: { x: 1, y: 1 } } })
        emit?.({ payload: { type: 'drop', paths: [3] as never, position: { x: 1, y: 1 } } })
        emit?.({ payload: { type: 'drop', paths: ['/a'], position: { x: 'x', y: 1 } as never } })
        expect(handler).not.toHaveBeenCalled()
        const many = Array.from({ length: 100 }, (_, i) => `/w/${i}`)
        emit?.({ payload: { type: 'drop', paths: many, position: { x: 1, y: 1 } } })
        expect(handler.mock.calls[0]![0].paths).toHaveLength(64)
    })

    it('stops listening, even when stopped before the listener is ready', async () => {
        const stop = onFilesDropped(vi.fn())
        stop()
        await settle()
        expect(unlisten).toHaveBeenCalledTimes(1)
    })

    it('asks the shell which paths are inside the folder, never judging them itself', async () => {
        invoke.mockResolvedValueOnce({ inside: ['a.txt'], outside: 1 })
        await expect(resolveDropped('/w', ['/w/a.txt', '/etc/hosts'])).resolves.toEqual({
            inside: ['a.txt'],
            outside: 1,
        })
        expect(invoke).toHaveBeenCalledWith('drop_resolve', {
            cwd: '/w',
            paths: ['/w/a.txt', '/etc/hosts'],
        })
    })

    it('tells the shell which documents can come whole', async () => {
        invoke.mockResolvedValueOnce({ inside: [], outside: 0, files: [] })
        const documents = { maxBytes: 1000, endings: ['pdf', 'docx'] }
        await resolveDropped('/w', ['/w/a.docx'], documents)
        expect(invoke).toHaveBeenLastCalledWith('drop_resolve', {
            cwd: '/w',
            paths: ['/w/a.docx'],
            documents,
        })
    })
})
