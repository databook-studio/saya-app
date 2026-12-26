import {
    DEFAULT_QUEUED_EVENTS,
    DEFAULT_REQUEST_TIMEOUT_MS,
    type AcpClientOptions,
    type PromptOptions,
} from './client-options'
import { notificationEvent } from './client-events'
import { MAX_LINE_BYTES, MAX_REQUEST_BYTES } from './protocol/framing'
import { assertSupportedEngine, initializeParams, promptParams } from './client-params'
import { JsonRpcConnection, type RequestOptions } from './connection'
import { EventHub } from './event-hub'
import type { AcpEvent, EventFilter } from './events'
import { registerInbound } from './inbound'
import { PermissionSlot } from './permission-slot'
import type { PermissionHandler } from './protocol/permission'
import { AbortedError, CapabilityError, ProtocolError } from './protocol/errors'
import type { PromptBlock } from './protocol/content'
import type { ConfigOption } from './protocol/config-options'
import {
    parseConfigOptionsResult,
    parseInitializeResult,
    parsePromptResult,
    parseSessionList,
    parseSessionPage,
    type SessionPage,
    parseSessionOpened,
    type AgentCapabilities,
    type InitializeResult,
    type PromptResult,
    type SessionOpened,
    type SessionSummary,
} from './protocol/results'
import {
    parseSessionDetails,
    SESSION_DETAILS_METHOD,
    type SessionDetails,
} from './saya/session-details'
import { SayaExtensions } from './saya/extensions'
import { SessionScopes } from './scopes'
import type { Unsubscribe } from './transport/types'

export type { AcpClientOptions, PromptOptions } from './client-options'

/**
 * Typed ACP client. It presents; it never decides: no retries of side-effecting calls, no
 * self-answered approvals, no reordering or filtering of updates, no prompt building.
 */
export class AcpClient {
    private readonly conn: JsonRpcConnection
    private readonly scopes = new SessionScopes()
    private readonly hub: EventHub
    private readonly permissions: PermissionSlot
    private readonly requestTimeoutMs: number
    private readonly promptTimeoutMs: number
    private initialized: InitializeResult | undefined

    /** Jobs, grants, MCP, memory, fork and rewind: the SAYA extensions. */
    readonly saya = new SayaExtensions({
        call: (method, params, options) => this.call(method, params, options),
        require: (name, has) => this.requireCapability(name, has),
        capabilities: () => this.capabilities,
    })

    constructor(private readonly options: AcpClientOptions) {
        this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_REQUEST_TIMEOUT_MS
        this.promptTimeoutMs = options.promptTimeoutMs ?? 0
        this.hub = new EventHub(options.maxQueuedEvents ?? DEFAULT_QUEUED_EVENTS)
        this.conn = new JsonRpcConnection({
            transport: options.transport,
            maxLineBytes: options.maxLineBytes,
            maxPending: options.maxPendingRequests,
        })
        this.conn.onNotification((method, params) => this.onNotification(method, params))
        this.conn.onProtocolError(error => this.hub.emit({ type: 'protocol_error', error }))
        this.conn.onClose(() => {
            this.scopes.abortAll()
            this.hub.endAll()
        })
        this.permissions = new PermissionSlot(options.handlers?.requestPermission)
        registerInbound(
            this.conn,
            this.permissions,
            options.handlers?.insertText,
            this.scopes,
            {
                handler: options.handlers?.askUser,
                limits: () => this.initialized?.capabilities.saya.askUser,
            },
            options.handlers?.reminder
        )
    }

    get capabilities(): AgentCapabilities | undefined {
        return this.initialized?.capabilities
    }

    /** The longest request this engine reads, in bytes. */
    get requestLimit(): number {
        const named = this.initialized?.capabilities.saya.maxRequestBytes
        const fallback = this.options.maxLineBytes ?? MAX_LINE_BYTES
        return Math.min(named ?? fallback, MAX_REQUEST_BYTES)
    }

    /** False means every approval request is denied. */
    get hasPermissionHandler(): boolean {
        return this.permissions.registration !== undefined
    }

    get closed(): boolean {
        return this.conn.closed
    }

    /** Idempotent once it has succeeded: later calls send nothing. */
    /** Whether `initialize` asked for written titles; fixed for the life of this client. */
    get requestsTitles(): boolean {
        return this.options.generateTitles === true
    }

    async initialize(signal?: AbortSignal): Promise<InitializeResult> {
        if (this.initialized) return this.initialized
        const params = initializeParams(this.options)
        const result = parseInitializeResult(await this.call('initialize', params, { signal }))
        assertSupportedEngine(result)
        this.initialized = result
        this.conn.limitRequests(this.requestLimit)
        return result
    }

    async newSession(args: { cwd: string; signal?: AbortSignal }): Promise<SessionOpened> {
        this.requireInitialized()
        const params = { cwd: args.cwd, mcpServers: [] }
        // The engine may be waiting for the person (a key prompt): no client timeout.
        const result = await this.call('session/new', params, {
            signal: args.signal,
            timeoutMs: 0,
        })
        return parseSessionOpened('session/new', result)
    }

    /** History replays as updates first: open `events()` before calling. */
    async loadSession(args: {
        sessionId: string
        cwd: string
        signal?: AbortSignal
    }): Promise<SessionOpened> {
        this.requireCapability('loadSession', caps => caps.loadSession)
        const { sessionId, cwd, signal } = args
        const params = { sessionId, cwd, mcpServers: [] }
        const result = await this.call('session/load', params, { signal, timeoutMs: 0 })
        return parseSessionOpened('session/load', result, args.sessionId)
    }

    async listSessions(
        args: { cwd?: string; signal?: AbortSignal } = {}
    ): Promise<SessionSummary[]> {
        this.requireCapability('sessionCapabilities.list', caps => caps.sessions.list)
        const params = args.cwd === undefined ? {} : { cwd: args.cwd }
        return parseSessionList(await this.call('session/list', params, { signal: args.signal }))
    }

    async sessionPage(args: { cwd?: string; cursor?: string } = {}): Promise<SessionPage> {
        this.requireCapability('sessionCapabilities.list', caps => caps.sessions.list)
        const params = {
            ...(args.cwd === undefined ? {} : { cwd: args.cwd }),
            ...(args.cursor === undefined ? {} : { cursor: args.cursor }),
        }
        return parseSessionPage(await this.call('session/list', params, {}))
    }

    /** Deletes a saved session for good. `force` stops what runs and drops unapplied changes. */
    /** `unfinished`: the engine could not remove all of it; asking again goes on. */
    async deleteSession(
        sessionId: string,
        options: { force?: boolean } = {}
    ): Promise<{ unfinished?: true }> {
        this.requireCapability('sessionCapabilities.delete', caps => caps.sessions.delete === true)
        const force = options.force ? { _meta: { saya: { force: true } } } : {}
        const answer = await this.call('session/delete', { sessionId, ...force }, {})
        this.scopes.abort(sessionId)
        const meta = (answer as { _meta?: { saya?: { pending?: unknown } } } | null)?._meta
        return meta?.saya?.pending ? { unfinished: true } : {}
    }

    async closeSession(sessionId: string, signal?: AbortSignal): Promise<void> {
        this.requireCapability('sessionCapabilities.close', caps => caps.sessions.close)
        await this.call('session/close', { sessionId }, { signal })
        this.scopes.abort(sessionId)
    }

    async prompt(
        sessionId: string,
        content: string | readonly PromptBlock[],
        options: PromptOptions = {}
    ): Promise<PromptResult> {
        this.requireInitialized()
        const { signal } = options
        if (signal?.aborted) throw new AbortedError('session/prompt')
        if (options.context) {
            this.requireCapability(
                '_meta.saya.contextAttach',
                caps => caps.saya.contextAttach !== undefined
            )
        }
        const params = promptParams(sessionId, content, options.context)
        const onAbort = () => void this.cancel(sessionId).catch(() => undefined)
        signal?.addEventListener('abort', onAbort, { once: true })
        try {
            const timeoutMs = options.timeoutMs ?? this.promptTimeoutMs
            return parsePromptResult(
                await this.conn.request('session/prompt', params, { timeoutMs })
            )
        } finally {
            signal?.removeEventListener('abort', onAbort)
            this.scopes.abort(sessionId)
        }
    }

    /** What the open session loaded; needs the engine to advertise it. */
    async sessionDetails(sessionId: string, signal?: AbortSignal): Promise<SessionDetails> {
        this.requireCapability(
            '_meta.saya.sessionDetails',
            caps => caps.saya.sessionDetails !== undefined
        )
        return parseSessionDetails(
            await this.call(SESSION_DETAILS_METHOD, { sessionId }, { signal })
        )
    }

    /** Stops the turn in flight. Stale approval prompts for the session are removed. */
    async cancel(sessionId: string): Promise<void> {
        this.scopes.abort(sessionId)
        await this.conn.notify('session/cancel', { sessionId })
    }

    async setConfigOption(
        sessionId: string,
        configId: string,
        value: string,
        signal?: AbortSignal
    ): Promise<ConfigOption[]> {
        this.requireInitialized()
        const params = { sessionId, configId, value }
        return parseConfigOptionsResult(
            await this.call('session/set_config_option', params, { signal })
        )
    }

    async setMode(sessionId: string, modeId: string, signal?: AbortSignal): Promise<void> {
        this.requireInitialized()
        await this.call('session/set_mode', { sessionId, modeId }, { signal })
    }

    /** A stream of events from now on. Ends when the transport closes or the consumer returns. */
    events(filter: EventFilter = {}): AsyncIterableIterator<AcpEvent> {
        return this.hub.stream(filter, this.conn.closed)
    }

    /** A synchronous listener for stores that fold events into state. */
    onEvent(listener: (event: AcpEvent) => void): Unsubscribe {
        return this.hub.listen(listener)
    }

    /**
     * Attaches the approval handler after construction. Without one every request is denied.
     * A new registration replaces the old one; unsubscribing or being replaced cancels its open
     * prompts (the engine sees a denial). `insertText` is fixed at `initialize`.
     */
    onPermissionRequest(handler: PermissionHandler): Unsubscribe {
        return this.permissions.set(handler)
    }

    async close(): Promise<void> {
        await this.conn.close()
    }

    private call(method: string, params: unknown, options: RequestOptions): Promise<unknown> {
        return this.conn.request(method, params, { timeoutMs: this.requestTimeoutMs, ...options })
    }

    private requireInitialized(): AgentCapabilities {
        if (!this.initialized) throw new ProtocolError('initialize() must succeed first')
        return this.initialized.capabilities
    }

    private requireCapability(name: string, has: (caps: AgentCapabilities) => boolean): void {
        if (!has(this.requireInitialized())) throw new CapabilityError(name)
    }

    private onNotification(method: string, params: unknown): void {
        this.hub.emit(notificationEvent(method, params))
    }
}
