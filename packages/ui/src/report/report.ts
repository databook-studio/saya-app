/**
 * The text of a problem report. Only versions, the system and a kind of error in the app's own
 * words go in: never chat text, names of files, addresses, model output or logs.
 */
import type { TurnReason } from '../state/turn-error'
import type { EngineState } from '../state/types'

const TURN: Record<TurnReason, string> = {
    key_rejected: 'The provider refused the key',
    no_credit: 'The provider account had no credit',
    access_denied: 'The provider denied access',
    model_unavailable: 'The model was not available',
    context_too_long: 'The conversation was too long for the model',
    rate_limited: 'The provider limited the rate',
    provider_error: 'The provider reported an error',
    request_rejected: 'The provider refused the request',
    unreachable: 'The provider could not be reached',
}

export const LOAD_KIND = 'A chat did not open'

export const turnKind = (reason: TurnReason | undefined): string =>
    reason ? TURN[reason] : 'A reply failed'

const ENGINE: Partial<Record<EngineState['state'], string>> = {
    crashed: 'The engine stopped',
    incompatible: 'The engine was not compatible with the app',
    missing_key: 'No provider key was set',
    error: 'The engine reported a problem',
}

export const engineKind = (engine: EngineState): string | undefined => ENGINE[engine.state]

export interface ReportFacts {
    appVersion?: string | undefined
    build?: string | undefined
    engineVersion?: string | undefined
    engineCommit?: string | undefined
    system?: string | undefined
    lastError?: string | undefined
}

export function reportText(facts: ReportFacts): string {
    const { appVersion, build, engineVersion, engineCommit, system, lastError } = facts
    const app = appVersion ? `${appVersion}${build ? ` (${build})` : ''}` : 'version unknown'
    const engine = engineVersion
        ? `${engineVersion}${engineCommit ? ` (${engineCommit})` : ''}`
        : 'version unknown'
    return [
        'What happened:',
        '',
        '',
        `SAYA ${app}`,
        `Engine ${engine}`,
        `System: ${system ?? 'unknown'}`,
        `Last error: ${lastError ?? 'none seen'}`,
        '',
    ].join('\n')
}
