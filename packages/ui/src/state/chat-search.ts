import type { SessionView, TranscriptItem } from './types'

/** The longest query that is searched; anything after it is ignored. */
export const MAX_QUERY = 100
/** How much of one chat's text is searched, from its start. */
export const MAX_SEARCHED_CHARS = 20_000
/** How many chats are searched at most. */
export const MAX_SEARCHED_CHATS = 300

/** Lower-cased text per transcript, kept until the transcript changes. */
const cache = new WeakMap<readonly TranscriptItem[], string>()

function textOf(items: readonly TranscriptItem[]): string {
    const known = cache.get(items)
    if (known !== undefined) return known
    let text = ''
    for (const item of items) {
        if (item.kind !== 'user' && item.kind !== 'agent') continue
        text += `${item.text}\n`
        if (text.length >= MAX_SEARCHED_CHARS) break
    }
    const bounded = text.slice(0, MAX_SEARCHED_CHARS).toLowerCase()
    cache.set(items, bounded)
    return bounded
}

/**
 * The chats whose messages (what was asked and what SAYA replied) contain the query. It reads
 * only the transcripts this app already holds in memory: no engine call, bounded in chats,
 * characters and query length. Titles are matched separately, so one letter is not searched here.
 */
export function transcriptMatches(
    sessions: readonly SessionView[],
    query: string
): ReadonlySet<string> {
    const q = query.trim().toLowerCase().slice(0, MAX_QUERY)
    const found = new Set<string>()
    if (q.length < 2) return found
    for (const session of sessions.slice(0, MAX_SEARCHED_CHATS))
        if (textOf(session.items).includes(q)) found.add(session.sessionId)
    return found
}
