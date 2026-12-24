import type { ProviderPreset, SetupStatus } from '@saya/acp-client'
import { keyOptional, kindOf } from '../providers/model'

/**
 * Whether the model alone can be changed. A plan states the whole `[ai]` choice, so the key
 * reference must be one that can be written back. A custom address is not reported to us: the
 * review of the plan refuses a change that would remove it (see `ONLY_THE_MODEL`).
 */
export const ONLY_THE_MODEL: readonly string[] = ['ai.model']

export function defaultModelTarget(
    providers: readonly ProviderPreset[],
    status: SetupStatus
): { provider: ProviderPreset; keyName?: string } | undefined {
    const provider = providers.find(p => p.id === status.provider)
    if (!provider) return
    const kind = kindOf(provider)
    if (kind !== 'key' && kind !== 'local') return
    if (status.keySource === 'keyring' && status.keyName)
        return { provider, keyName: status.keyName }
    if (status.keySource === 'env' && status.keyName === provider.keyEnvVar) return { provider }
    if (status.keySource === 'none' && keyOptional(provider)) return { provider }
}
