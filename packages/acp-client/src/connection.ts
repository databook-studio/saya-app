import {
    AbortedError,
    LimitError,
    ProtocolError,
    RpcError,
    TransportClosedError,
} from './protocol/errors'
import { PendingRequests } from './pending'
import { encodeFrame, MAX_LINE_BYTES, utf8Length } from './protocol/framing'
import { parseMessage, RpcCode, type IncomingMessage, type JsonRpcId } from './protocol/jsonrpc'
import type { Transport, Unsubscribe } from './transport/types'

export interface ConnectionOptions {
    transport: Transport
    /** Longest line accepted or sent, in bytes. Default: the engine's 1 MiB. */
    maxLineBytes?: number
    /** Most requests waiting for a response. Default 64. */
    maxPending?: number
    /** Most agent requests being handled at once. Default 64. */
    maxInbound?: number
    /** Timeout applied to a request that does not set its own. 0 or absent: none. */
    defaultTimeoutMs?: number
}

export interface RequestOptions {
    /** Overrides the default timeout. 0 means no timeout. */
    timeoutMs?: number
    signal?: AbortSignal
}

export interface HandlerContext {
    id: JsonRpcId
    /** Aborts when the connection closes. */
    signal: AbortSignal
}

export type RequestHandler = (params: unknown, ctx: HandlerContext) => unknown | Promise<unknown>
export type NotificationListener = (method: string, params: unknown) => void

/**
 * JSON-RPC 2.0 over a line transport: request ids, responses, notifications, and
 * agent-to-client requests. It never retries, reorders or filters anything.
 */
export class JsonRpcConnection {
    private readonly transport: Transport
    private readonly maxLineBytes: number
    private maxSendBytes: number
    private readonly maxInbound: number
    private readonly defaultTimeoutMs: number
    private readonly pending: PendingRequests
    private readonly handlers = new Map<string, RequestHandler>()
    private readonly listeners = new Set<NotificationListener>()
    private readonly errorListeners = new Set<(error: Error) => void>()
    private readonly closeListeners = new Set<(error: Error | undefined) => void>()
    private readonly inbound = new Set<AbortController>()
    private readonly offs: Unsubscribe[] = []
    private nextId = 1
    private closeReason: Error | undefined
    private isClosed = false

    constructor(options: ConnectionOptions) {
        this.transport = options.transport
        this.maxLineBytes = options.maxLineBytes ?? MAX_LINE_BYTES
        this.maxSendBytes = this.maxLineBytes
        this.pending = new PendingRequests(options.maxPending ?? 64)
        this.maxInbound = options.maxInbound ?? 64
        this.defaultTimeoutMs = options.defaultTimeoutMs ?? 0
        this.offs.push(this.transport.onLine(line => this.handleLine(line)))
        this.offs.push(this.transport.onClose(error => this.handleClose(error)))
    }

    get closed(): boolean {
        return this.isClosed
    }

    get pendingCount(): number {
        return this.pending.size
    }

    /** The engine said how long a request it reads; what it sends us keeps its own bound. */
    limitRequests(bytes: number): void {
        this.maxSendBytes = bytes
    }

    setRequestHandler(method: string, handler: RequestHandler): void {
        this.handlers.set(method, handler)
    }

    onNotification(listener: NotificationListener): Unsubscribe {
        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    /** Fires once when the connection ends, with the transport's error when it had one. */
    onClose(listener: (error: Error | undefined) => void): Unsubscribe {
        if (this.isClosed) {
            listener(this.closeReason)
            return () => undefined
        }
        this.closeListeners.add(listener)
        return () => {
            this.closeListeners.delete(listener)
        }
    }

    /** Malformed lines, oversize lines and responses nobody asked for. */
    onProtocolError(listener: (error: Error) => void): Unsubscribe {
        this.errorListeners.add(listener)
        return () => {
            this.errorListeners.delete(listener)
        }
    }

    request(method: string, params?: unknown, options: RequestOptions = {}): Promise<unknown> {
        if (this.isClosed) return Promise.reject(this.closedError())
        if (options.signal?.aborted) return Promise.reject(new AbortedError(method))
        if (this.pending.full) {
            return Promise.reject(new LimitError('too many requests in flight'))
        }
        const id = this.nextId++
        let line: string
        try {
            line = encodeFrame(this.frame({ id, method }, params), this.maxSendBytes)
        } catch (error) {
            return Promise.reject(error)
        }
        return new Promise<unknown>((resolve, reject) => {
            const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs
            const waits = { timeoutMs, signal: options.signal }
            this.pending.add(id, method, waits, resolve, reject, utf8Length(line))
            this.write(line, error => this.pending.settle(id, error))
        })
    }

    async notify(method: string, params?: unknown): Promise<void> {
        if (this.isClosed) throw this.closedError()
        const line = encodeFrame(this.frame({ method }, params), this.maxSendBytes)
        await this.transport.send(line)
    }

    async close(): Promise<void> {
        if (this.isClosed) return
        this.handleClose()
        await this.transport.close()
    }

    private frame(head: Record<string, unknown>, params: unknown): Record<string, unknown> {
        const frame: Record<string, unknown> = { jsonrpc: '2.0', ...head }
        if (params !== undefined) frame.params = params
        return frame
    }

    private write(line: string, onError: (error: Error) => void): void {
        try {
            const sent = this.transport.send(line)
            if (sent) sent.catch(error => onError(toError(error)))
        } catch (error) {
            onError(toError(error))
        }
    }

    private handleLine(line: string): void {
        if (this.isClosed) return
        if (utf8Length(line) > this.maxLineBytes) {
            this.reportError(new LimitError(`incoming line exceeds ${this.maxLineBytes} bytes`))
            return
        }
        let message: IncomingMessage
        try {
            message = parseMessage(line)
        } catch (error) {
            this.reportError(toError(error))
            return
        }
        if (message.kind === 'response') this.handleResponse(message)
        else if (message.kind === 'notification') {
            for (const listener of [...this.listeners]) listener(message.method, message.params)
        } else void this.handleRequest(message.id, message.method, message.params)
    }

    private handleResponse(message: Extract<IncomingMessage, { kind: 'response' }>): void {
        const { id } = message
        if (id === null) {
            if (this.refusedAsTooLarge(message.error)) return
            const detail = message.error ? `${message.error.message} (${message.error.code})` : ''
            this.reportError(new ProtocolError(`response without an id ${detail}`.trim()))
            return
        }
        const method = this.pending.methodOf(id)
        if (method === undefined) {
            if (this.pending.forgetAbandoned(id)) return
            this.reportError(new ProtocolError(`response to unknown request id ${String(id)}`))
            return
        }
        if (message.error) {
            const { code, message: text, data } = message.error
            this.pending.settle(id, new RpcError(method, code, text, data))
        } else this.pending.settle(id, undefined, message.result)
    }

    /**
     * A line the engine will not read gets an answer with no id, so the request it was would
     * wait for ever. It can only be the longest one waiting.
     */
    private refusedAsTooLarge(error: { code: number; message: string } | undefined): boolean {
        if (error?.code !== RpcCode.InvalidRequest || !/too large/i.test(error.message))
            return false
        const id = this.pending.largest()
        const method = id === undefined ? undefined : this.pending.methodOf(id)
        if (id === undefined || method === undefined) return false
        this.pending.settle(id, new RpcError(method, error.code, error.message))
        return true
    }

    private async handleRequest(id: JsonRpcId, method: string, params: unknown): Promise<void> {
        const handler = this.handlers.get(method)
        if (!handler) return this.respondError(id, RpcCode.MethodNotFound, 'method not found')
        if (this.inbound.size >= this.maxInbound) {
            return this.respondError(id, RpcCode.Busy, 'too many requests in flight')
        }
        const controller = new AbortController()
        this.inbound.add(controller)
        try {
            const result = await handler(params, { id, signal: controller.signal })
            this.respond({ jsonrpc: '2.0', id, result: result ?? null })
        } catch (error) {
            const code = error instanceof RpcError ? error.code : RpcCode.InternalError
            const text = error instanceof Error ? error.message : 'internal error'
            this.respondError(id, code, text)
        } finally {
            this.inbound.delete(controller)
        }
    }

    private respondError(id: JsonRpcId, code: number, message: string): void {
        this.respond({ jsonrpc: '2.0', id, error: { code, message } })
    }

    private respond(frame: unknown): void {
        if (this.isClosed) return
        this.write(encodeFrame(frame, this.maxLineBytes), error => this.reportError(error))
    }

    private reportError(error: Error): void {
        for (const listener of [...this.errorListeners]) listener(error)
    }

    private handleClose(error?: Error): void {
        if (this.isClosed) return
        this.isClosed = true
        this.closeReason = error
        for (const controller of this.inbound) controller.abort()
        this.pending.rejectAll(this.closedError())
        this.offs.forEach(off => off())
        for (const listener of [...this.closeListeners]) listener(error)
    }

    private closedError(): TransportClosedError {
        return new TransportClosedError(this.closeReason?.message)
    }
}

function toError(value: unknown): Error {
    return value instanceof Error ? value : new Error(String(value))
}
