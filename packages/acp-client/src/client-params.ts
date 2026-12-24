import type { AcpClientOptions } from './client-options'
import type { PromptBlock } from './protocol/content'
import { IncompatibleEngineError } from './protocol/errors'
import type { InitializeResult } from './protocol/results'
import { isSupportedVersion, SUPPORTED_ACP_RANGE } from './protocol/version'
import type { SayaClientCapabilities } from './saya/capabilities'
import { validateContext, type ContextItem } from './saya/context'

/** The `initialize` request: advertises only the client hooks that were registered. */
export function initializeParams(options: AcpClientOptions): Record<string, unknown> {
    const clientCapabilities: { _meta?: { saya: SayaClientCapabilities } } = {}
    const saya: SayaClientCapabilities = {}
    if (options.handlers?.insertText) saya.insertText = true
    if (options.handlers?.askUser) saya.askUser = true
    if (options.generateTitles) saya.generateTitles = true
    if (Object.keys(saya).length > 0) clientCapabilities._meta = { saya }
    const params: Record<string, unknown> = {
        protocolVersion: SUPPORTED_ACP_RANGE.max,
        clientCapabilities,
    }
    if (options.clientInfo) params.clientInfo = options.clientInfo
    return params
}

/** The `session/prompt` request; bounded context goes under `_meta.saya.context`. */
export function promptParams(
    sessionId: string,
    content: string | readonly PromptBlock[],
    context: readonly ContextItem[] | undefined
): Record<string, unknown> {
    const params: Record<string, unknown> = {
        sessionId,
        prompt: typeof content === 'string' ? [{ type: 'text', text: content }] : content,
    }
    if (context) {
        validateContext(context)
        params._meta = { saya: { context } }
    }
    return params
}

/** Throws when the engine speaks a protocol version outside the supported range. */
export function assertSupportedEngine(result: InitializeResult): void {
    if (isSupportedVersion(result.protocolVersion)) return
    throw new IncompatibleEngineError(
        result.protocolVersion,
        SUPPORTED_ACP_RANGE.min,
        SUPPORTED_ACP_RANGE.max,
        result.agentInfo?.version
    )
}
