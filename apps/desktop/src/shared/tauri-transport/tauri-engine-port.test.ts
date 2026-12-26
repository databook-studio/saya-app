import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { EngineEvent } from './engine-port'
import { EngineCommandError } from './engine-port'

const invoke = vi.fn()
const listeners = new Map<string, (event: { payload: unknown }) => void>()
const listen = vi.fn(async (name: string, cb: (event: { payload: unknown }) => void) => {
    listeners.set(name, cb)
    return () => listeners.delete(name)
})

vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invoke(...args) }))
vi.mock('@tauri-apps/api/event', () => ({
    listen: (...args: Parameters<typeof listen>) => listen(...args),
}))

const { createTauriEnginePort } = await import('./tauri-engine-port')

beforeEach(() => {
    invoke.mockReset()
    listeners.clear()
})

describe('createTauriEnginePort', () => {
    it('calls the engine commands by their snake_case names, with only the line as an argument', async () => {
        const port = createTauriEnginePort()
        invoke.mockResolvedValueOnce(3)
        await expect(port.start()).resolves.toBe(3)
        await port.send('{"a":1}')
        await port.stop()
        await port.diagnostics()
        expect(invoke.mock.calls).toEqual([
            ['engine_start', undefined],
            ['engine_send', { line: '{"a":1}' }],
            ['engine_stop', undefined],
            ['engine_diagnostics', undefined],
        ])
    })

    it('turns the shell error shape into a typed error', async () => {
        invoke.mockRejectedValueOnce({ kind: 'spawn', message: 'could not start the engine: x' })
        const error = await createTauriEnginePort()
            .start()
            .catch((e: unknown) => e)
        expect(error).toBeInstanceOf(EngineCommandError)
        expect((error as EngineCommandError).kind).toBe('spawn')
        invoke.mockRejectedValueOnce('plain string')
        await expect(createTauriEnginePort().stop()).rejects.toThrow('plain string')
    })

    it('has words for an error the shell sends without any', async () => {
        invoke.mockRejectedValueOnce({ kind: 'already_running' })
        await expect(createTauriEnginePort().start()).rejects.toThrow(
            'The engine is already running.'
        )
        invoke.mockRejectedValueOnce({ kind: 'odd' })
        await expect(createTauriEnginePort().start()).rejects.toThrow('Something went wrong (odd).')
    })

    it('maps the three engine events and unlistens all of them', async () => {
        const port = createTauriEnginePort()
        const seen: EngineEvent[] = []
        const off = await port.listen(event => seen.push(event))
        listeners.get('engine://line')?.({ payload: { generation: 1, line: 'x' } })
        listeners.get('engine://stderr')?.({ payload: { generation: 1, line: 'warn' } })
        listeners.get('engine://exit')?.({
            payload: { generation: 1, code: 0, signal: null, reason: null },
        })
        expect(seen).toEqual([
            { type: 'line', generation: 1, line: 'x' },
            { type: 'stderr', generation: 1, line: 'warn' },
            { type: 'exit', generation: 1, code: 0, signal: null, reason: null },
        ])
        off()
        expect(listeners.size).toBe(0)
    })
})
