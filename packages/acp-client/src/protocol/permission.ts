import { parseToolContent, TOOL_KINDS, TOOL_STATUSES } from './content'
import { isObj, Reader } from './guards'
import { parseWorkerRef, type WorkerRef } from '../saya/team'
import { parseMcpTarget, type McpTarget } from '../saya/mcp-target'
import type { ToolCallFields } from './updates'

export const REQUEST_PERMISSION = 'session/request_permission'

export type PermissionOptionKind = 'allow_once' | 'allow_always' | 'reject_once' | 'reject_always'
const OPTION_KINDS: readonly PermissionOptionKind[] = [
    'allow_once',
    'allow_always',
    'reject_once',
    'reject_always',
]

export interface PermissionOption {
    optionId: string
    name: string
    kind: PermissionOptionKind
}

/** What the engine asks the user to approve. Render it exactly as described. */
export interface PermissionRequest {
    sessionId: string
    toolCall: ToolCallFields
    options: PermissionOption[]
    /** Set when the request is the engine asking to move this task to a stronger model. */
    escalation?: EscalationAsk
    /** Set when a team worker (not the lead) is asking (`_meta.saya.worker`). */
    worker?: WorkerRef
    /** Where a call to an MCP tool goes, when the engine says. */
    mcp?: McpTarget
}

/** `_meta.saya.escalation`: which model, and the one line of why. */
export interface EscalationAsk {
    profile: string
    model: string
    reason: string
}

function parseEscalation(meta: unknown): EscalationAsk | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.escalation)) return undefined
    const e = meta.saya.escalation
    if (typeof e.profile !== 'string' || typeof e.model !== 'string') return undefined
    return {
        profile: e.profile,
        model: e.model,
        reason: typeof e.reason === 'string' ? e.reason : '',
    }
}

/** The user's answer. Anything that is not an explicit selection is `cancelled` (a denial). */
export type PermissionDecision =
    { outcome: 'selected'; optionId: string } | { outcome: 'cancelled' }

export interface PermissionContext {
    /** Aborts when the turn ends or is cancelled, or the session closes: the prompt is stale. */
    signal: AbortSignal
}

export type PermissionHandler = (
    request: PermissionRequest,
    ctx: PermissionContext
) => PermissionDecision | Promise<PermissionDecision>

export function parsePermissionRequest(params: unknown): PermissionRequest {
    const r = new Reader(REQUEST_PERMISSION)
    const p = r.obj(params, 'params')
    const call = r.obj(p.toolCall, 'params.toolCall')
    const toolCall: ToolCallFields = { toolCallId: r.str(call, 'toolCallId', 'params.toolCall') }
    const title = r.optStr(call, 'title', 'params.toolCall')
    if (title !== undefined) toolCall.title = title
    if (call.kind !== undefined)
        toolCall.kind = r.oneOf(call, 'kind', 'params.toolCall', TOOL_KINDS)
    if (call.status !== undefined) {
        toolCall.status = r.oneOf(call, 'status', 'params.toolCall', TOOL_STATUSES)
    }
    const content = r.optArr(call, 'content', 'params.toolCall')
    if (content) {
        toolCall.content = content.map((c, i) =>
            parseToolContent(r, c, `params.toolCall.content[${i}]`)
        )
    }
    if ('rawInput' in call) toolCall.rawInput = call.rawInput
    const escalation = parseEscalation(p._meta)
    const worker = parseWorkerRef(p._meta)
    const mcp = parseMcpTarget(p._meta)
    return {
        ...(escalation ? { escalation } : {}),
        ...(worker ? { worker } : {}),
        ...(mcp ? { mcp } : {}),
        sessionId: r.str(p, 'sessionId', 'params'),
        toolCall,
        options: r.arr(p, 'options', 'params').map((item, i) => {
            const at = `params.options[${i}]`
            const o = r.obj(item, at)
            return {
                optionId: r.str(o, 'optionId', at),
                name: r.str(o, 'name', at),
                kind: r.oneOf(o, 'kind', at, OPTION_KINDS),
            }
        }),
    }
}
