/** The pages the preview may show: plain http on this computer. The shell checks again with
 * the same rules; this check only lets the address bar say no before asking. */

export const MAX_PREVIEW_URL = 2048

export type PreviewUrl = { ok: true; url: string } | { ok: false; message: string }

const REFUSED =
    'The preview opens only http addresses on this computer: localhost, *.localhost, 127.0.0.1 or [::1].'

/** What a person types without a scheme: a local host, an optional port, an optional path. */
const BARE_LOCAL =
    /^(?:localhost|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#].*)?$/i

/** The names the app's own pages and commands answer to: never previewed. */
const APP_HOST = /(^|\.)(tauri|ipc|asset)\.localhost$/

function isLocalHost(host: string): boolean {
    if (APP_HOST.test(host)) return false
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return true
    const name = host.endsWith('.localhost') ? host.slice(0, -'.localhost'.length) : undefined
    return name !== undefined && name !== '' && !name.startsWith('.')
}

/** Normalises what was typed into an address the preview may load, or says why not. */
export function parsePreviewUrl(input: string): PreviewUrl {
    const text = input.trim()
    if (text === '') return { ok: false, message: 'Enter an address.' }
    if (text.length > MAX_PREVIEW_URL) return { ok: false, message: 'That address is too long.' }
    let url: URL
    try {
        url = new URL(BARE_LOCAL.test(text) ? `http://${text}` : text)
    } catch {
        return { ok: false, message: REFUSED }
    }
    const allowed =
        url.protocol === 'http:' &&
        url.username === '' &&
        url.password === '' &&
        isLocalHost(url.hostname)
    return allowed ? { ok: true, url: url.href } : { ok: false, message: REFUSED }
}
