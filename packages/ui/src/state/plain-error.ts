import { inAppWords } from './engine-words'
import { ProtocolError, RequestTimeoutError, RpcError } from '@saya/acp-client'

/**
 * A failure in words for a person: no method names or numeric codes. The full text is kept
 * in the diagnostics (the console).
 */
export function plainError(error: unknown): string | undefined {
    if (!(error instanceof Error) || !error.message) return undefined
    const plain =
        error instanceof RpcError
            ? error.detail
            : error instanceof RequestTimeoutError
              ? 'The engine did not answer in time.'
              : error instanceof ProtocolError
                ? 'The engine sent something SAYA could not read.'
                : error.message
    if (plain !== error.message) console.warn('saya ui:', error.message)
    return inAppWords(plain) || 'Something went wrong.'
}
