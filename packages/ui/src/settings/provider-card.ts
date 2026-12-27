import type { ProviderPreset, SetupStatus } from '@saya/acp-client'
import type { Outcome } from '../providers/ProviderStatus'
import { keyOptional, kindOf } from '../providers/model'
import { keyStoreName } from '../providers/key-store'
import type { Tone } from './kit'

/** The providers that are set up here: the one in use, and any with a key of its own. */
export function connected(
    list: readonly ProviderPreset[],
    status: SetupStatus | undefined
): ProviderPreset[] {
    return list.filter(
        p =>
            p.connection?.active ||
            p.connection?.keyStored ||
            p.connection?.envKey ||
            p.id === status?.provider
    )
}

export const inUse = (p: ProviderPreset, status: SetupStatus | undefined): boolean =>
    p.connection?.active === true || p.id === status?.provider

/** Where the key is kept, in words. A key is never read back, so this is all that is said. */
export function keyPlace(p: ProviderPreset, status: SetupStatus | undefined): string {
    if (kindOf(p) === 'local') return 'Runs on this computer'
    const active = inUse(p, status)
    if (p.connection?.keyStored || (active && status?.keySource === 'keyring'))
        return `Key kept in ${keyStoreName()}`
    if (p.connection?.envKey || (active && status?.keySource === 'env'))
        return p.keyEnvVar ? `Key from ${p.keyEnvVar}` : 'Key from an environment variable'
    if (active && status?.keySource === 'file') return 'Key from a file'
    return 'No key'
}

export function cardStatus(
    p: ProviderPreset,
    status: SetupStatus | undefined,
    tested: Outcome | undefined
): { tone: Tone; words: string } {
    if (tested === 'working') return { tone: 'ok', words: 'Working' }
    if (tested === 'failed') return { tone: 'error', words: 'Not working' }
    if (inUse(p, status) && status) {
        if (status.keySource === 'none' && !keyOptional(p))
            return { tone: 'warning', words: 'Key missing' }
        if (status.problems.length > 0) return { tone: 'warning', words: 'Needs attention' }
    }
    return { tone: 'neutral', words: 'Not tested' }
}
