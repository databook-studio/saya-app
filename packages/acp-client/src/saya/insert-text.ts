import { Reader } from '../protocol/guards'

export const INSERT_TEXT_METHOD = '_saya/insertText'

/** The agent asks the host to put text in its editor. */
export interface InsertTextRequest {
    sessionId: string
    text: string
    language?: string
    /** `cursor` (default when absent) or `newCell`. */
    target?: string
}

export interface InsertTextResult {
    /** True only if the host really inserted the text. False tells the model nothing changed. */
    applied: boolean
}

export interface InsertTextContext {
    /** Aborts when the turn is cancelled or the session or connection closes. */
    signal: AbortSignal
}

export type InsertTextHandler = (
    request: InsertTextRequest,
    ctx: InsertTextContext
) => InsertTextResult | Promise<InsertTextResult>

export function parseInsertTextRequest(params: unknown): InsertTextRequest {
    const r = new Reader(INSERT_TEXT_METHOD)
    const p = r.obj(params, 'params')
    const request: InsertTextRequest = {
        sessionId: r.str(p, 'sessionId', 'params'),
        text: r.str(p, 'text', 'params'),
    }
    const language = r.optStr(p, 'language', 'params')
    const target = r.optStr(p, 'target', 'params')
    if (language !== undefined) request.language = language
    if (target !== undefined) request.target = target
    return request
}
