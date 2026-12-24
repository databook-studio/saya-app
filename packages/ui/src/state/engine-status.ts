import { IncompatibleEngineError, RpcError, TransportClosedError } from '@saya/acp-client'
import { plainError } from './plain-error'
import { turnReason } from './turn-error'
import type { EngineState } from './types'

/** Words an engine message uses when no provider key is configured. Presentation hint only. */
const MISSING_KEY = /\b(api[ _-]?keys?|provider keys?|secret reference|credentials?)\b/i

export const errorMessage = (error: unknown): string => plainError(error) ?? 'Something went wrong.'

/**
 * Maps a failure to the screen the user sees. The engine's own sentence is kept; this only chooses the heading and the actions around it.
 */
export function classifyEngineError(error: unknown): EngineState {
    const message = errorMessage(error)
    if (error instanceof IncompatibleEngineError) {
        return {
            state: 'incompatible',
            message,
            engineProtocol: error.engineProtocolVersion,
            supported: { min: error.supportedMin, max: error.supportedMax },
            engineVersion: error.engineVersion,
        }
    }
    if (error instanceof TransportClosedError) return { state: 'crashed', message }
    // A provider that refused one turn is not an engine without a key.
    if (error instanceof RpcError && !turnReason(error) && MISSING_KEY.test(message)) {
        return { state: 'missing_key', message }
    }
    return { state: 'error', message }
}

/** True when the failure should change the engine status, not just show one message. */
export const isEngineFailure = (error: unknown): boolean => {
    const status = classifyEngineError(error).state
    return status === 'crashed' || status === 'missing_key' || status === 'incompatible'
}
