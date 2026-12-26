import { TransportBus, type Transport, type Unsubscribe } from '@saya/acp-client'
import { EngineCommandError, type EngineEvent, type EnginePort, type Unlisten } from './engine-port'

export interface EngineExit {
    code: number | null
    signal: number | null
    reason: string | null
}

/** The engine ended without the app asking for it. */
export class EngineExitedError extends Error {
    readonly exit: EngineExit
    constructor(exit: EngineExit) {
        super(describeExit(exit))
        this.name = 'EngineExitedError'
        this.exit = exit
    }
}

export function describeExit(exit: EngineExit): string {
    if (exit.reason === 'line_too_long') return 'The engine sent a line that was too long.'
    if (exit.reason === 'not_utf8') return 'The engine sent output that is not text.'
    if (exit.code !== null) return `The engine exited (code ${exit.code}).`
    if (exit.signal !== null) return `The engine was stopped (signal ${exit.signal}).`
    return 'The engine exited.'
}

/**
 * Starts the engine. One that is running already belongs to a page that is gone (the page was
 * loaded again): nothing can speak to it any more, so it is stopped first.
 */
async function startAfresh(port: EnginePort): Promise<number> {
    try {
        return await port.start()
    } catch (error) {
        if (!(error instanceof EngineCommandError) || error.kind !== 'already_running') throw error
        await port.stop()
        return port.start()
    }
}

/**
 * `Transport` over the Rust shell's engine relay. One instance is one engine process
 * (one generation); events of any other generation are ignored.
 */
export class TauriTransport implements Transport {
    private readonly bus = new TransportBus()
    private readonly stderrHandlers = new Set<(line: string) => void>()
    private closing = false
    private ended = false
    private exitInfo: EngineExit | undefined

    private constructor(
        private readonly port: EnginePort,
        readonly generation: number,
        private readonly unlisten: Unlisten
    ) {}

    /** Subscribes to the engine events, then starts the engine. Rejects if it cannot start. */
    static async start(port: EnginePort): Promise<TauriTransport> {
        const early: EngineEvent[] = []
        const live: { transport?: TauriTransport } = {}
        const unlisten = await port.listen(event => {
            if (live.transport) live.transport.handle(event)
            else early.push(event)
        })
        let generation: number
        try {
            generation = await startAfresh(port)
        } catch (error) {
            unlisten()
            throw error
        }
        const transport = new TauriTransport(port, generation, unlisten)
        live.transport = transport
        for (const event of early) transport.handle(event)
        return transport
    }

    get exit(): EngineExit | undefined {
        return this.exitInfo
    }

    send(line: string): Promise<void> {
        if (this.ended) return Promise.reject(new Error('the engine is not running'))
        return this.port.send(line)
    }

    onLine(handler: (line: string) => void): Unsubscribe {
        return this.bus.onLine(handler)
    }

    onClose(handler: (error?: Error) => void): Unsubscribe {
        return this.bus.onClose(handler)
    }

    /** Redacted stderr lines as they arrive, for the diagnostics view only. */
    onStderr(handler: (line: string) => void): Unsubscribe {
        this.stderrHandlers.add(handler)
        return () => {
            this.stderrHandlers.delete(handler)
        }
    }

    async close(): Promise<void> {
        if (this.ended) return
        this.closing = true
        try {
            await this.port.stop()
        } catch {
            // Stopping an engine that already ended is fine.
        }
        this.finish()
    }

    private handle(event: EngineEvent): void {
        if (event.generation !== this.generation || this.ended) return
        switch (event.type) {
            case 'line':
                this.bus.emitLine(event.line)
                return
            case 'stderr':
                for (const handler of [...this.stderrHandlers]) handler(event.line)
                return
            case 'exit':
                this.exitInfo = { code: event.code, signal: event.signal, reason: event.reason }
                this.finish(this.closing ? undefined : new EngineExitedError(this.exitInfo))
                return
            default: {
                const _never: never = event
                return _never
            }
        }
    }

    private finish(error?: Error): void {
        if (this.ended) return
        this.ended = true
        this.unlisten()
        this.bus.emitClose(error)
    }
}
