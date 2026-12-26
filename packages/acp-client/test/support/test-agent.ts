import type { MemoryEnd } from '../../src/transport/memory'

type Frame = Record<string, unknown>
export const SILENT = Symbol('silent')

type Responder = (params: Record<string, unknown>, frame: Frame) => unknown

export const INIT_RESULT = {
    protocolVersion: 1,
    agentInfo: { name: 'saya', title: 'Saya', version: '0.5.8' },
    authMethods: [],
    agentCapabilities: {
        loadSession: true,
        promptCapabilities: { audio: false, embeddedContext: true, image: true },
        sessionCapabilities: { close: {}, list: {} },
        _meta: {
            saya: {
                contextAttach: { maxItemBytes: 16384, maxItems: 8, maxTotalBytes: 65536 },
                insertText: { maxBytes: 65536, targets: ['cursor', 'newCell'] },
                hostConnections: { maxConnections: 16, kinds: ['sqlite'] },
            },
        },
    },
}

/** A tiny scripted agent for tests: answers requests by method, records every frame it gets. */
export class TestAgent {
    readonly received: Frame[] = []
    private readonly responders = new Map<string, Responder>()

    constructor(readonly end: MemoryEnd) {
        end.onLine(line => this.onLine(line))
        this.on('initialize', () => INIT_RESULT)
    }

    on(method: string, responder: Responder): this {
        this.responders.set(method, responder)
        return this
    }

    send(frame: Frame): void {
        this.end.send(JSON.stringify({ jsonrpc: '2.0', ...frame }))
    }

    update(sessionId: string, update: Frame): void {
        this.send({ method: 'session/update', params: { sessionId, update } })
    }

    private onLine(line: string): void {
        const frame = JSON.parse(line) as Frame
        this.received.push(frame)
        if (typeof frame.method !== 'string' || frame.id === undefined) return
        const responder = this.responders.get(frame.method)
        if (!responder) {
            this.send({ id: frame.id, error: { code: -32601, message: 'method not found' } })
            return
        }
        try {
            const result = responder((frame.params ?? {}) as Record<string, unknown>, frame)
            if (result === SILENT) return
            this.send({ id: frame.id, result })
        } catch (error) {
            const e = error as { code?: number; message?: string; data?: unknown }
            const told = { code: e.code ?? -32603, message: e.message ?? '', data: e.data }
            this.send({ id: frame.id, error: told })
        }
    }
}

export const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0))
