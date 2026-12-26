import type { SetupChange } from '@saya/acp-client'
import { definitionOf } from '../providers/advanced-model'

const NAMES: Record<string, string> = {
    'ai.provider': 'Provider',
    'ai.model': 'Model',
    'ai.base_url': 'Address',
    'ai.api_key': 'Key',
    'ai.review.auto': 'Review after changes',
    'ai.escalation.when': 'When stuck',
    'permissions.allow_bypass_in_editors': 'Allow Bypass permissions in chats',
    'memory.choices': 'Ask before remembering a choice',
}

const JOBS: Record<string, string> = {
    plan: 'Planning',
    build: 'Doing the work',
    side: 'Small jobs',
    review: 'Review',
    escalate: 'Stronger model',
    fallback: 'When a model fails',
}

const CLOUD: Record<string, string> = {
    api_version: 'API version',
    auth: 'Sign-in method',
    location: 'Location',
    region: 'Region',
}

/** What a setting is called on screen. */
export function settingName(path: string): string {
    if (NAMES[path]) return NAMES[path]
    if (path.startsWith('ai.roles.')) return JOBS[path.slice(9)] ?? path
    if (path.startsWith('ai.cloud.')) return CLOUD[path.slice(9)] ?? path
    if (path.startsWith('ai.endpoints.')) return `Saved model “${path.slice(13)}”`
    return definitionOf(path)?.label ?? path
}

/** A value as a person reads it: a key reference says where the key is, never its syntax. */
export function valueWords(path: string, value: string, store: string): string {
    const named = /^\{ (keyring|env) = "(.*)" \}$/.exec(value)
    if (named)
        return named[1] === 'env' ? `Read from ${named[2]}` : `Kept in ${store} as “${named[2]}”`
    if (value === 'true') return 'On'
    if (value === 'false') return 'Off'
    return path === 'ai.api_key' && value.startsWith('{') ? 'Read from a file' : value
}

/** One planned change as a sentence. */
export function changeSentence(change: SetupChange, store = 'key store'): string {
    const { path, before, after } = change
    const name = settingName(path)
    const words = (value: string) => valueWords(path, value, store)
    if (path.startsWith('ai.endpoints.')) {
        const saved = `the saved model “${path.slice(13)}”`
        if (after === null) return `Removes ${saved}.`
        return `${before === undefined ? 'Adds' : 'Changes'} ${saved}: ${after}.`
    }
    if (path.startsWith('ai.roles.') && path !== 'ai.roles.fallback')
        return after === null
            ? `${name} goes back to the default model.`
            : `${name} will use ${after}.`
    if (path === 'ai.base_url' && after === null)
        return `Custom address ${before ?? ''} is removed.`
    if (after === null) return `${name} is removed.`
    if (after === 'true' || after === 'false')
        return `${name} is turned ${after === 'true' ? 'on' : 'off'}.`
    if (before === undefined) return `${name} is set to ${words(after)}.`
    return `${name} changes from ${words(before)} to ${words(after)}.`
}

/** Where the key will be read from; nothing when this step does not know. */
export function keySentence(
    keyName: string | undefined,
    envVar: string | undefined,
    store: string
): string | undefined {
    if (keyName) return `Your key is kept in your ${store} as “${keyName}”.`
    return envVar ? `Your key is read from ${envVar} on this computer.` : undefined
}
