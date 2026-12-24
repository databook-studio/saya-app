import type {
    EngineDiagnostics,
    EngineEvent,
    EnginePort,
    Unlisten,
} from '@/shared/tauri-transport/engine-port'

/** The engine's version as the fake reports it. */
export const FAKE_AGENT = { name: 'saya', title: 'Saya', version: '0.5.8' }

type Frame = Record<string, unknown>

/**
 * A fake shell + engine behind `EnginePort`. It answers `initialize` and `session/new` the
 * way the real engine does (shapes from the recorded transcripts) and lets a test push
 * events (stderr, exit) or break each call.
 */
export class FakeEnginePort implements EnginePort {
    generation = 0
    readonly sent: string[] = []
    started = 0
    stopped = 0
    startError: Error | undefined
    protocolVersion = 1
    /** Answer to `session/new`; set to an error object to refuse. */
    newSessionError: { code: number; message: string } | undefined
    stderr: string[] = []
    /** Set: the engine advertises first-run setup and answers `_saya/setup/<name>` with these. */
    setup: Record<string, unknown> | undefined
    private handlers = new Set<(event: EngineEvent) => void>()

    async listen(handler: (event: EngineEvent) => void): Promise<Unlisten> {
        this.handlers.add(handler)
        return () => {
            this.handlers.delete(handler)
        }
    }

    get listeners(): number {
        return this.handlers.size
    }

    async start(): Promise<number> {
        if (this.startError) throw this.startError
        this.started += 1
        this.generation += 1
        return this.generation
    }

    async stop(): Promise<void> {
        this.stopped += 1
    }

    async diagnostics(): Promise<EngineDiagnostics> {
        return { running: true, generation: this.generation, stderr: this.stderr, last_exit: null }
    }

    async send(line: string): Promise<void> {
        this.sent.push(line)
        const frame = JSON.parse(line) as Frame
        if (frame.id === undefined || typeof frame.method !== 'string') return
        queueMicrotask(() => this.reply(frame))
    }

    emit(event: EngineEvent): void {
        for (const handler of [...this.handlers]) handler(event)
    }

    emitLine(frame: Frame, generation = this.generation): void {
        this.emit({ type: 'line', generation, line: JSON.stringify({ jsonrpc: '2.0', ...frame }) })
    }

    emitExit(code: number | null, reason: string | null = null, generation = this.generation) {
        this.emit({ type: 'exit', generation, code, signal: null, reason })
    }

    private reply(frame: Frame): void {
        const id = frame.id
        if (frame.method === 'initialize') {
            this.emitLine({
                id,
                result: {
                    protocolVersion: this.protocolVersion,
                    agentInfo: FAKE_AGENT,
                    authMethods: [],
                    agentCapabilities: {
                        loadSession: true,
                        promptCapabilities: { audio: false, embeddedContext: true, image: true },
                        sessionCapabilities: { close: {}, list: {} },
                        ...(this.setup ? { _meta: { saya: { setup: {} } } } : {}),
                    },
                },
            })
        } else if (frame.method === 'session/new') {
            if (this.newSessionError) this.emitLine({ id, error: this.newSessionError })
            else this.emitLine({ id, result: { sessionId: 'sess-1', configOptions: [] } })
        } else if (frame.method === 'session/list') {
            this.emitLine({ id, result: { sessions: [] } })
        } else if (frame.method === 'session/prompt') {
            this.emitLine({ id, result: { stopReason: 'end_turn' } })
        } else if (this.setup && String(frame.method).startsWith('_saya/setup/')) {
            this.emitLine({ id, result: this.setup[String(frame.method).slice(12)] ?? {} })
        } else {
            this.emitLine({ id, error: { code: -32601, message: 'method not found' } })
        }
    }
}
