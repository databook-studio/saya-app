import type { JsonRpcConnection } from './connection'
import { ProtocolError, RpcError } from './protocol/errors'
import { RpcCode } from './protocol/jsonrpc'
import {
    parsePermissionRequest,
    REQUEST_PERMISSION,
    type PermissionDecision,
    type PermissionHandler,
} from './protocol/permission'
import {
    INSERT_TEXT_METHOD,
    parseInsertTextRequest,
    type InsertTextHandler,
    type InsertTextResult,
} from './saya/insert-text'
import {
    ASK_USER_METHOD,
    askUserWire,
    parseAskUserRequest,
    type AskUserHandler,
    type AskUserLimits,
} from './saya/ask-user'
import {
    parseReminderRequest,
    REMINDER_METHOD,
    reminderWire,
    type ReminderHandler,
} from './saya/reminder'
import type { PermissionSlot } from './permission-slot'
import type { SessionScopes } from './scopes'

export interface ClientHandlers {
    /** Shows the engine's approval request and returns the user's answer. Never auto-answers. */
    requestPermission?: PermissionHandler
    /** Puts text in the host's editor. Providing it advertises the `insertText` capability. */
    insertText?: InsertTextHandler
    /** Shows the agent's question. Providing it advertises the `askUser` capability. */
    askUser?: AskUserHandler
    /** Sets and lists timers and reminders. Providing it advertises the `reminders` capability. */
    reminder?: ReminderHandler
}

const DENIED = { outcome: { outcome: 'cancelled' } } as const

const invalidParams = (method: string, error: unknown): RpcError =>
    new RpcError(
        method,
        RpcCode.InvalidParams,
        error instanceof ProtocolError ? error.message : 'invalid params'
    )

/**
 * Wires agent-to-client requests. Approval is fail-closed: no handler, a throwing handler,
 * an option that was not offered, or a stale prompt all answer `cancelled`, never a yes.
 */
export function registerInbound(
    conn: JsonRpcConnection,
    permissions: PermissionSlot,
    insertText: InsertTextHandler | undefined,
    scopes: SessionScopes,
    ask?: { handler: AskUserHandler | undefined; limits: () => AskUserLimits | undefined },
    reminder?: ReminderHandler
): void {
    conn.setRequestHandler(REQUEST_PERMISSION, async (params, ctx) => {
        let request: ReturnType<typeof parsePermissionRequest>
        try {
            request = parsePermissionRequest(params)
        } catch (error) {
            throw invalidParams(REQUEST_PERMISSION, error)
        }
        const registration = permissions.registration
        if (!registration) return DENIED
        const scope = scopes.open(request.sessionId, ctx.signal)
        const onEnded = () => scope.abort()
        registration.signal.addEventListener('abort', onEnded, { once: true })
        try {
            const decision: PermissionDecision = await registration.handler(request, {
                signal: scope.signal,
            })
            const offered =
                decision.outcome === 'selected' &&
                request.options.some(o => o.optionId === decision.optionId)
            if (!offered || scope.signal.aborted) return DENIED
            return {
                outcome: {
                    outcome: 'selected',
                    optionId: (decision as { optionId: string }).optionId,
                },
            }
        } catch {
            return DENIED
        } finally {
            registration.signal.removeEventListener('abort', onEnded)
            scope.dispose()
        }
    })

    if (ask?.handler) {
        const askUser = ask.handler
        conn.setRequestHandler(ASK_USER_METHOD, async (params, ctx) => {
            let request: ReturnType<typeof parseAskUserRequest>
            try {
                request = parseAskUserRequest(params, ask.limits())
            } catch (error) {
                throw invalidParams(ASK_USER_METHOD, error)
            }
            const scope = scopes.open(request.sessionId, ctx.signal)
            try {
                return askUserWire(await askUser(request, { signal: scope.signal }))
            } catch {
                return { cancelled: true }
            } finally {
                scope.dispose()
            }
        })
    }

    if (reminder) registerReminder(conn, reminder, scopes)

    if (!insertText) return
    conn.setRequestHandler(INSERT_TEXT_METHOD, async (params, ctx) => {
        let request: ReturnType<typeof parseInsertTextRequest>
        try {
            request = parseInsertTextRequest(params)
        } catch (error) {
            throw invalidParams(INSERT_TEXT_METHOD, error)
        }
        const scope = scopes.open(request.sessionId, ctx.signal)
        try {
            const result: InsertTextResult = await insertText(request, { signal: scope.signal })
            return { applied: result.applied === true }
        } finally {
            scope.dispose()
        }
    })
}

function registerReminder(
    conn: JsonRpcConnection,
    reminder: ReminderHandler,
    scopes: SessionScopes
): void {
    conn.setRequestHandler(REMINDER_METHOD, async (params, ctx) => {
        let request: ReturnType<typeof parseReminderRequest>
        try {
            request = parseReminderRequest(params)
        } catch (error) {
            throw invalidParams(REMINDER_METHOD, error)
        }
        const scope = scopes.open(request.sessionId, ctx.signal)
        try {
            return reminderWire(await reminder(request, { signal: scope.signal }))
        } catch {
            return reminderWire(undefined)
        } finally {
            scope.dispose()
        }
    })
}
