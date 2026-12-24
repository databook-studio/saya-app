import type { ProviderPreset, SetupStatus } from '@saya/acp-client'
import { keyOptional, kindOf } from '../providers/model'

const hostOf = (url: string | undefined): string | undefined => {
    try {
        return url === undefined ? undefined : new URL(url).host
    } catch {
        return undefined
    }
}

/**
 * Whether the model alone can be changed. A plan states the whole `[ai]` choice: an address or a
 * key reference left out of it is removed. So this answers only when both are sure to survive.
 */
export function defaultModelTarget(
    providers: readonly ProviderPreset[],
    status: SetupStatus
): { provider: ProviderPreset; keyName?: string } | undefined {
    const provider = providers.find(p => p.id === status.provider)
    if (!provider) return
    const kind = kindOf(provider)
    if (kind !== 'key' && kind !== 'local') return
    // The engine reports the host it contacts, which must be the provider's own.
    if (status.endpointHost !== undefined) {
        if (status.endpointHost !== hostOf(provider.defaultBaseUrl)) return
    }
    if (status.keySource === 'keyring' && status.keyName)
        return { provider, keyName: status.keyName }
    if (status.keySource === 'env' && status.keyName === provider.keyEnvVar) return { provider }
    if (status.keySource === 'none' && keyOptional(provider)) return { provider }
}
