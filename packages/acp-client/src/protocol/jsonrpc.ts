import { ProtocolError } from './errors'

export type JsonRpcId = string | number

export interface JsonRpcErrorObject {
    code: number
    message: string
    data?: unknown
}

export type IncomingMessage =
    | { kind: 'request'; id: JsonRpcId; method: string; params: unknown }
    | { kind: 'notification'; method: string; params: unknown }
    | { kind: 'response'; id: JsonRpcId | null; result?: unknown; error?: JsonRpcErrorObject }

/** Error codes the engine uses (see the engine's editors documentation). */
export const RpcCode = {
    ParseError: -32700,
    InvalidRequest: -32600,
    MethodNotFound: -32601,
    InvalidParams: -32602,
    InternalError: -32603,
    AuthRequired: -32000,
    /** A prompt (or built-in) was refused because one is already running. */
    Busy: -32001,
    /** A session that is not open. */
    ResourceNotFound: -32002,
} as const

const isId = (value: unknown): value is JsonRpcId =>
    typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value))

export function parseMessage(line: string): IncomingMessage {
    let value: unknown
    try {
        value = JSON.parse(line)
    } catch {
        throw new ProtocolError('line is not valid JSON')
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
        throw new ProtocolError('message is not a JSON object')
    }
    const m = value as Record<string, unknown>
    if (m.jsonrpc !== '2.0') throw new ProtocolError('message is not JSON-RPC 2.0')
    if ('method' in m) {
        if (typeof m.method !== 'string') throw new ProtocolError('method is not a string')
        if (!('id' in m)) return { kind: 'notification', method: m.method, params: m.params }
        if (!isId(m.id)) throw new ProtocolError('request id is not a string or number', m.method)
        return { kind: 'request', id: m.id, method: m.method, params: m.params }
    }
    if (!('id' in m)) throw new ProtocolError('message has neither method nor id')
    if (m.id !== null && !isId(m.id)) throw new ProtocolError('response id is not valid')
    if ('error' in m) {
        const e = m.error as Record<string, unknown> | null
        if (typeof e !== 'object' || e === null || typeof e.code !== 'number') {
            throw new ProtocolError('error object has no numeric code')
        }
        const error: JsonRpcErrorObject = {
            code: e.code,
            message: typeof e.message === 'string' ? e.message : '',
        }
        if ('data' in e) error.data = e.data
        return { kind: 'response', id: m.id, error }
    }
    if (!('result' in m)) throw new ProtocolError('response has neither result nor error')
    return { kind: 'response', id: m.id, result: m.result }
}
