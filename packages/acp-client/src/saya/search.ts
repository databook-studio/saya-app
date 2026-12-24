import { plainPath } from '../protocol/paths'
import { Reader } from '../protocol/guards'

export const SESSIONS_SEARCH_METHOD = '_saya/sessions/search'

/** One saved chat that holds the words. */
export interface SearchHit {
    sessionId: string
    cwd: string
    title: string
    updatedAt?: string
    /** Text around the words, redacted and at most 160 characters. */
    snippet: string
}

export interface SearchResult {
    hits: SearchHit[]
    /** A bound or the limit left chats unread. */
    truncated: boolean
    /** A newer search stopped this one. */
    cancelled?: boolean
}

export function parseSearchResult(value: unknown): SearchResult {
    const r = new Reader(SESSIONS_SEARCH_METHOD)
    const o = r.obj(value, 'result')
    const hits = r.arr(o, 'hits', 'result').map((item, i): SearchHit => {
        const at = `result.hits[${i}]`
        const h = r.obj(item, at)
        const hit: SearchHit = {
            sessionId: r.str(h, 'sessionId', at),
            cwd: plainPath(r.str(h, 'cwd', at)),
            title: r.optStr(h, 'title', at) ?? '',
            snippet: r.optStr(h, 'snippet', at) ?? '',
        }
        const updatedAt = r.optStr(h, 'updatedAt', at)
        if (updatedAt !== undefined) hit.updatedAt = updatedAt
        return hit
    })
    return {
        hits,
        truncated: o.truncated === true,
        ...(o.cancelled === true ? { cancelled: true } : {}),
    }
}
