import type { ProviderPreset } from '@saya/acp-client'
import { validBaseUrl } from '../setup/key-name'
import { keyOptional } from './model'

export type CloudValues = Record<string, string>

/** The questions a cloud route asks; none for any other provider. */
export const cloudFields = (p: ProviderPreset) => p.cloud?.fields ?? []

/** What was typed, trimmed, without the blanks: the route's whole answer. */
export function cloudAnswer(values: CloudValues): CloudValues {
    const out: CloudValues = {}
    for (const [key, value] of Object.entries(values)) {
        const text = value.trim()
        if (text !== '') out[key] = text
    }
    return out
}

/** The label of every required question still blank. */
export function missingCloud(p: ProviderPreset, values: CloudValues): string[] {
    const answer = cloudAnswer(values)
    return cloudFields(p)
        .filter(f => f.required && answer[f.key] === undefined)
        .map(f => f.label)
}

/** A typed endpoint must be an address the engine can use. */
export const cloudAddressOk = (values: CloudValues): boolean => {
    const text = values.baseUrl?.trim() ?? ''
    return text === '' || validBaseUrl(text)
}

/**
 * Whether the route signs in with an API key. The `auth` answer (or its placeholder, the route's
 * usual mode) decides; a route that does not ask follows the provider's own flag.
 */
export function cloudNeedsKey(p: ProviderPreset, values: CloudValues): boolean {
    const field = cloudFields(p).find(f => f.key === 'auth')
    if (!field) return !keyOptional(p)
    const mode = (values.auth?.trim() || field.placeholder || 'key').toLowerCase()
    return mode === 'key'
}
