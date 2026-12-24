import type {
    PhaseRole,
    ProfilesInfo,
    ProfileUpsert,
    ProviderPreset,
    RoleChanges,
    SetupPlanRequest,
} from '@saya/acp-client'
import { kindOf } from '../providers/model'
import { keyNameFor } from '../setup/key-name'

/** The name `[ai]` itself answers to; a profile cannot take it. */
const RESERVED = 'orchestrator'
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/
export const MAX_DESCRIPTION = 200

/** Why a profile name cannot be used, or undefined. `taken`: the other profiles' names. */
export function nameProblem(name: string, taken: readonly string[]): string | undefined {
    if (name === '') return 'Give the profile a name.'
    if (name === RESERVED) return 'That name is reserved.'
    if (!NAME.test(name))
        return 'Use letters, digits, - and _ (up to 48), starting with a letter or digit.'
    if (taken.includes(name)) return 'A profile with that name already exists.'
    return undefined
}

/** The description is one short line the engine can show; it is not a secret and not a note. */
export function descriptionProblem(text: string): string | undefined {
    if (/[\r\n]/.test(text)) return 'Keep the description to one line.'
    if (text.length > MAX_DESCRIPTION)
        return `Keep the description to ${MAX_DESCRIPTION} characters or fewer.`
    return undefined
}

export interface ProfileInput {
    name: string
    provider: ProviderPreset
    model: string
    baseUrl: string
    description: string
    /** The key store entry an existing profile already names. */
    keyName?: string | undefined
}

/** The change that writes one profile. A key the store holds is named; otherwise the variable is used. */
export function upsertRequest(input: ProfileInput): SetupPlanRequest {
    const { provider } = input
    const keyName =
        input.keyName ?? (provider.connection?.keyStored ? keyNameFor(provider.id) : undefined)
    const description = input.description.trim()
    const upsert: ProfileUpsert = {
        name: input.name,
        provider: provider.id,
        model: input.model.trim(),
        ...(input.baseUrl.trim() !== '' ? { baseUrl: input.baseUrl.trim() } : {}),
        ...(keyName ? { keyName } : {}),
        ...(description !== '' ? { description } : {}),
    }
    return { profiles: { upsert: [upsert] } }
}

export const removeRequest = (name: string): SetupPlanRequest => ({ profiles: { remove: [name] } })

export const rolesRequest = (roles: RoleChanges): SetupPlanRequest => ({ roles })

/** Only the roles that differ from what is set; "Main model" (an empty choice) removes one. */
export function roleChanges(
    before: ProfilesInfo['roles'],
    draft: Record<PhaseRole, string>
): RoleChanges {
    const out: RoleChanges = {}
    for (const role of ['plan', 'build', 'side'] as const)
        if (draft[role] !== (before[role]?.profile ?? ''))
            out[role] = draft[role] === '' ? null : draft[role]
    return out
}

/** The providers a profile can be made from: one with a key, a local runtime or a custom endpoint. */
export function connectedProviders(list: readonly ProviderPreset[]): ProviderPreset[] {
    return list.filter(p => {
        const kind = kindOf(p)
        if (kind === 'cloud') return false
        if (kind === 'local' || kind === 'compatible' || p.connection === undefined) return true
        return p.connection.active || p.connection.keyStored || p.connection.envKey
    })
}
