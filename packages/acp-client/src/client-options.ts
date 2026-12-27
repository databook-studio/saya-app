import type { ClientHandlers } from './inbound'
import type { ContextItem } from './saya/context'
import type { Transport } from './transport/types'

export interface AcpClientOptions {
    transport: Transport
    /** Sent in initialize when given. No personal data. */
    clientInfo?: { name: string; title?: string; version: string }
    handlers?: ClientHandlers
    /** Asks the engine for a short written title per new chat (one small model request). */
    generateTitles?: boolean
    /** The host shows what the engine says about spending (`_saya/spending/notice`). */
    spendingNotices?: boolean
    /** Timeout for every call except prompt. Default 30 s; 0 disables. */
    requestTimeoutMs?: number
    /** Timeout for a prompt. Default none: a turn ends when the engine says so. */
    promptTimeoutMs?: number
    maxLineBytes?: number
    maxPendingRequests?: number
    /** Events a slow consumer may fall behind before its stream ends with an error. */
    maxQueuedEvents?: number
}

export interface PromptOptions {
    /** Bounded context attached to this prompt only (`_meta.saya.context`). */
    context?: readonly ContextItem[]
    /** Aborting sends `session/cancel`; the promise then resolves with the engine's stop reason. */
    signal?: AbortSignal
    timeoutMs?: number
}

export const DEFAULT_REQUEST_TIMEOUT_MS = 30_000
export const DEFAULT_QUEUED_EVENTS = 10_000
