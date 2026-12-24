const VALID = /^[a-z0-9][a-z0-9_.-]{0,63}$/

/** The name a provider's key is stored under: the provider's id, made safe for the key store. */
export function keyNameFor(providerId: string): string | undefined {
    const name = providerId
        .toLowerCase()
        .replace(/[^a-z0-9_.-]+/g, '-')
        .replace(/^[^a-z0-9]+/, '')
        .slice(0, 64)
    return VALID.test(name) ? name : undefined
}

/** A base URL the engine can use: http(s), no credentials in it. */
export function validBaseUrl(text: string): boolean {
    try {
        const url = new URL(text)
        return (
            (url.protocol === 'https:' || url.protocol === 'http:') &&
            url.username === '' &&
            url.password === '' &&
            url.hostname !== ''
        )
    } catch {
        return false
    }
}

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * A host the engine will look for local runtimes on: a base URL on this computer. The engine
 * refuses any other, so another computer goes through the custom endpoint instead.
 */
export function loopbackBaseUrl(text: string): boolean {
    if (!validBaseUrl(text)) return false
    return LOOPBACK.has(new URL(text).hostname)
}
