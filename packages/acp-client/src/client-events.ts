import type { AcpEvent } from './events'
import { parseSessionUpdate, SESSION_UPDATE } from './protocol/updates'

/** Folds an inbound notification into an event; a malformed session update becomes a protocol error. */
export function notificationEvent(method: string, params: unknown): AcpEvent {
    if (method !== SESSION_UPDATE) return { type: 'notification', method, params }
    try {
        const { sessionId, update } = parseSessionUpdate(params)
        return { type: 'session_update', sessionId, update }
    } catch (error) {
        return { type: 'protocol_error', error: error as Error }
    }
}
