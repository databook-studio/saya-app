import type { AgentCapabilities, RewindScope } from '@saya/acp-client'
import type { EngineFeatures } from './types'

const SCOPES: readonly RewindScope[] = ['conversation', 'files', 'both']

/**
 * Fork and rewind, only when the engine advertised them. Both read the chat back afterwards
 * (close, then load), so an engine that cannot do that is treated as not offering them.
 */
export function historyFeatures(caps: AgentCapabilities): Partial<EngineFeatures> {
    if (!caps.loadSession || !caps.sessions.close) return {}
    const scopes = caps.saya.rewind?.scopes.filter((s): s is RewindScope =>
        (SCOPES as readonly string[]).includes(s)
    )
    const first = caps.saya.rewind?.beforeFirst
    return {
        ...(caps.saya.forkSession ? { fork: true as const } : {}),
        ...(scopes && scopes.length > 0 ? { rewind: scopes } : {}),
        ...(scopes && scopes.length > 0 && first ? { rewindFirst: first } : {}),
    }
}
