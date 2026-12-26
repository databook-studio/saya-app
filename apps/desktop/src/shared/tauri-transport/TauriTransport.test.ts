import { describe, expect, it, vi } from 'vitest'
import { FakeEnginePort } from '@/test/fake-engine-port'
import { EngineCommandError } from './engine-port'
import { EngineExitedError, TauriTransport } from './TauriTransport'

describe('TauriTransport', () => {
    it('subscribes before it starts the engine, and delivers lines of its generation in order', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        const lines: string[] = []
        transport.onLine(line => lines.push(line))
        port.emit({ type: 'line', generation: 1, line: 'a' })
        port.emit({ type: 'line', generation: 1, line: 'b' })
        expect(lines).toEqual(['a', 'b'])
        expect(transport.generation).toBe(1)
    })

    it('holds events that arrive while the start call is still pending', async () => {
        const port = new FakeEnginePort()
        const start = port.start.bind(port)
        port.start = async () => {
            const generation = await start()
            port.emit({ type: 'line', generation, line: 'early' })
            port.emit({ type: 'line', generation: 99, line: 'stale' })
            return generation
        }
        const transport = await TauriTransport.start(port)
        const lines: string[] = []
        transport.onLine(line => lines.push(line))
        expect(lines).toEqual(['early'])
    })

    it('stops an engine that an earlier page left running, and starts its own', async () => {
        const port = new FakeEnginePort()
        const start = port.start.bind(port)
        port.start = async () => {
            if (port.stopped === 0) throw new EngineCommandError('already_running', '')
            return start()
        }
        const transport = await TauriTransport.start(port)
        expect(port.stopped).toBe(1)
        expect(transport.generation).toBe(1)
    })

    it('gives up when the engine cannot be stopped, or will not start for another reason', async () => {
        const port = new FakeEnginePort()
        port.startError = new EngineCommandError('already_running', 'still there')
        await expect(TauriTransport.start(port)).rejects.toThrow('still there')
        expect([port.stopped, port.listeners]).toEqual([1, 0])
        port.startError = new EngineCommandError('spawn', 'no such file')
        await expect(TauriTransport.start(port)).rejects.toThrow('no such file')
        expect(port.stopped).toBe(1)
    })

    it('ignores events from another generation', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        const lines: string[] = []
        const closed = vi.fn()
        transport.onLine(line => lines.push(line))
        transport.onClose(closed)
        port.emit({ type: 'line', generation: 7, line: 'other' })
        port.emitExit(1, null, 7)
        expect(lines).toEqual([])
        expect(closed).not.toHaveBeenCalled()
    })

    it('sends lines through the port unchanged and surfaces write failures', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        await transport.send('{"jsonrpc":"2.0"}')
        expect(port.sent).toEqual(['{"jsonrpc":"2.0"}'])
        port.send = vi.fn().mockRejectedValue(new Error('broken pipe'))
        await expect(transport.send('x')).rejects.toThrow('broken pipe')
    })

    it('reports an unrequested exit as an error with the exit code', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        const closed = vi.fn()
        transport.onClose(closed)
        port.emitExit(2)
        const error = closed.mock.calls[0]?.[0]
        expect(error).toBeInstanceOf(EngineExitedError)
        expect((error as Error).message).toBe('The engine exited (code 2).')
        expect(transport.exit).toEqual({ code: 2, signal: null, reason: null })
        expect(port.listeners).toBe(0)
        await expect(transport.send('x')).rejects.toThrow('not running')
    })

    it('names the reason when the shell ended the session itself', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        const closed = vi.fn()
        transport.onClose(closed)
        port.emitExit(null, 'line_too_long')
        expect((closed.mock.calls[0]?.[0] as Error).message).toMatch(/too long/)
    })

    it('close stops the engine once and closes cleanly, without an error', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        const closed = vi.fn()
        transport.onClose(closed)
        await transport.close()
        await transport.close()
        expect(port.stopped).toBe(1)
        expect(closed).toHaveBeenCalledTimes(1)
        expect(closed).toHaveBeenCalledWith(undefined)
        expect(port.listeners).toBe(0)
    })

    it('close tolerates a stop that fails', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        port.stop = vi.fn().mockRejectedValue(new Error('gone'))
        await expect(transport.close()).resolves.toBeUndefined()
    })

    it('forwards stderr lines to diagnostics listeners until they unsubscribe', async () => {
        const port = new FakeEnginePort()
        const transport = await TauriTransport.start(port)
        const seen: string[] = []
        const off = transport.onStderr(line => seen.push(line))
        port.emit({ type: 'stderr', generation: 1, line: 'one' })
        off()
        port.emit({ type: 'stderr', generation: 1, line: 'two' })
        expect(seen).toEqual(['one'])
    })

    it('unsubscribes and rethrows when the engine cannot start', async () => {
        const port = new FakeEnginePort()
        port.startError = new Error('no sidecar')
        await expect(TauriTransport.start(port)).rejects.toThrow('no sidecar')
        expect(port.listeners).toBe(0)
    })
})
