import { AcpClient, createMemoryPair, type MemoryEnd } from '@saya/acp-client'
import { ScriptedAgent } from '../src/dev/scripted-agent'
import { createChatClient } from '../src/state/questions'

type Frame = Record<string, unknown>
type Responder = (params: Record<string, unknown>) => unknown
export const SILENT = Symbol('silent')

export const INIT = {
    protocolVersion: 1,
    agentInfo: { name: 'saya', title: 'Saya', version: '0.5.8' },
    authMethods: [],
    agentCapabilities: {
        loadSession: true,
        promptCapabilities: { audio: false, embeddedContext: true, image: true },
        sessionCapabilities: { close: {}, list: {} },
    },
}

export const MODES = {
    currentModeId: 'ask',
    availableModes: [
        { id: 'ask', name: 'Ask' },
        { id: 'accept-edits', name: 'Accept edits' },
        { id: 'read-only', name: 'Read only' },
    ],
}

/** A small hand-driven engine: answers by method, records every frame the client sends. */
export class FakeEngine {
    readonly received: Frame[] = []
    private readonly responders = new Map<string, Responder>()
    private opened = 0

    constructor(readonly end: MemoryEnd) {
        end.onLine(line => this.onLine(line))
        this.on('initialize', () => INIT)
        this.on('session/new', () => ({
            sessionId: `s${++this.opened}`,
            modes: MODES,
            configOptions: [],
        }))
        this.on('session/list', () => ({ sessions: [] }))
    }

    on(method: string, responder: Responder): this {
        this.responders.set(method, responder)
        return this
    }

    count(method: string): number {
        return this.received.filter(f => f.method === method).length
    }

    send(frame: Frame): void {
        this.end.send(JSON.stringify({ jsonrpc: '2.0', ...frame }))
    }

    update(sessionId: string, update: Frame): void {
        this.send({ method: 'session/update', params: { sessionId, update } })
    }

    chunk(sessionId: string, text: string): void {
        this.update(sessionId, {
            sessionUpdate: 'agent_message_chunk',
            content: { type: 'text', text },
        })
    }

    /** Answers a request the responder left silent, once the test says so. */
    reply(method: string, result: unknown): void {
        const frame = [...this.received].reverse().find(f => f.method === method)
        if (frame) this.send({ id: frame.id, result })
    }

    /** Refuses the last request of a method left unanswered. */
    fail(method: string, code: number, message: string): void {
        const frame = [...this.received].reverse().find(f => f.method === method)
        if (frame) this.send({ id: frame.id, error: { code, message } })
    }

    private onLine(line: string): void {
        const frame = JSON.parse(line) as Frame
        this.received.push(frame)
        if (typeof frame.method !== 'string' || frame.id === undefined) return
        const responder = this.responders.get(frame.method)
        if (!responder)
            return this.send({ id: frame.id, error: { code: -32601, message: 'method not found' } })
        try {
            const result = responder((frame.params ?? {}) as Record<string, unknown>)
            if (result !== SILENT) this.send({ id: frame.id, result })
        } catch (error) {
            const e = error as { code?: number; message?: string }
            this.send({ id: frame.id, error: { code: e.code ?? -32603, message: e.message ?? '' } })
        }
    }
}

/** `questions`: the client can show the agent's questions, as the app's client does. */
export function fakeSetup(options: { questions?: boolean } = {}) {
    const pair = createMemoryPair()
    const engine = new FakeEngine(pair.agent)
    const client = options.questions
        ? createChatClient({ transport: pair.client })
        : new AcpClient({ transport: pair.client })
    return { pair, engine, client }
}

export function scriptedSetup(delayMs = 0) {
    const pair = createMemoryPair()
    const agent = new ScriptedAgent(pair.agent, { delayMs })
    const client = new AcpClient({ transport: pair.client })
    return { pair, agent, client }
}
