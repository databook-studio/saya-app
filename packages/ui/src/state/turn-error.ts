import { RpcError } from '@saya/acp-client'

/** The engine's `data.reason` values: each is about one turn, never the engine itself. */
const REASONS = [
    'key_rejected',
    'no_credit',
    'access_denied',
    'model_unavailable',
    'context_too_long',
    'rate_limited',
    'provider_error',
    'request_rejected',
    'unreachable',
] as const

export type TurnReason = (typeof REASONS)[number]

/** Sending again cannot help these until something in the provider settings changes. */
const NEEDS_SETTINGS: readonly TurnReason[] = [
    'key_rejected',
    'no_credit',
    'model_unavailable',
    'access_denied',
]

export function turnReason(error: unknown): TurnReason | undefined {
    if (!(error instanceof RpcError)) return undefined
    const reason = (error.data as { reason?: unknown } | null | undefined)?.reason
    return REASONS.find(known => known === reason)
}

export const needsProviderSettings = (reason: TurnReason | undefined): boolean =>
    reason !== undefined && NEEDS_SETTINGS.includes(reason)

/** The id of the turn a failed prompt recorded (`error.data.messageId`), when the engine says. */
export function turnMessageId(error: unknown): string | undefined {
    if (!(error instanceof RpcError)) return undefined
    const id = (error.data as { messageId?: unknown } | null | undefined)?.messageId
    return typeof id === 'string' && id !== '' ? id : undefined
}
