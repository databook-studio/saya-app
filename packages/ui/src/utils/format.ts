/** 12 345 -> "12.3k". Used for token counts. */
export function formatTokens(n: number): string {
    if (n < 1000) return String(Math.round(n))
    if (n < 1_000_000) return `${trim(n / 1000)}k`
    return `${trim(n / 1_000_000)}M`
}

const trim = (n: number): string => (n >= 100 ? n.toFixed(0) : n.toFixed(1)).replace(/\.0$/, '')

let chatsRoot: string | undefined

/** Where the shell keeps the folders of chats without one. There is one shell to a window. */
export function setChatsRoot(root: string | undefined): void {
    chatsRoot = root || undefined
}

/** A folder the shell made for a chat without one, or the place that holds them. */
export function isChatFolder(path: string): boolean {
    if (!chatsRoot || !path.startsWith(chatsRoot)) return false
    return /^([\\/][^\\/]+)?$/.test(path.slice(chatsRoot.length))
}

/**
 * The last path segment, for display (the full path stays in a tooltip). A chat without a
 * folder has one only the shell cares about, so it is not named.
 */
export function baseName(path: string): string {
    if (isChatFolder(path)) return 'No folder'
    const parts = path.split(/[\\/]+/).filter(Boolean)
    return parts[parts.length - 1] ?? path
}

/** Cuts text to at most `max` characters, reporting whether it was cut. */
export function bound(text: string, max: number): { text: string; cut: boolean } {
    return text.length <= max ? { text, cut: false } : { text: text.slice(0, max), cut: true }
}

/** "5 minutes ago" style label for a session's last activity; empty when unparseable. */
export function relativeTime(iso: string | undefined, now: number = Date.now()): string {
    if (!iso) return ''
    const then = Date.parse(iso)
    if (Number.isNaN(then)) return ''
    const minutes = Math.max(0, Math.round((now - then) / 60_000))
    if (minutes < 1) return 'Just now'
    if (minutes < 60) return `${minutes} min ago`
    const hours = Math.round(minutes / 60)
    if (hours < 24) return `${hours} h ago`
    return `${Math.round(hours / 24)} d ago`
}

export const cx = (...parts: (string | false | undefined | null)[]): string =>
    parts.filter(Boolean).join(' ')
