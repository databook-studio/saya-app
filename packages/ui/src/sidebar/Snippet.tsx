import { createContext, type ReactNode } from 'react'

/** The snippet to show under a chat's row while a search finds it. */
export const SnippetContext = createContext<
    { query: string; of: (sessionId: string) => string | undefined } | undefined
>(undefined)

/** The most text kept before the first marked word: the narrowest row still shows the word. */
const LEAD = 12

/** A row shows only the start of a line, so a long lead is cut to the last few whole words. */
export function trimLead(text: string, query: string): string {
    const at = text.toLowerCase().indexOf(query.toLowerCase())
    if (at <= LEAD) return text
    const before = text.slice(at - LEAD, at)
    // Start after a space, unless the cut already fell on one.
    const whole = /\s/.test(text[at - LEAD - 1]!) ? before : before.replace(/^\S*/, '')
    return `…${whole.trimStart()}${text.slice(at)}`
}

/** The engine's text with the searched words marked. It is shown as text, never as markup. */
export function Snippet({ text, query }: { text: string; query: string }) {
    const words = query.toLowerCase()
    const shown = trimLead(text, query)
    const lower = shown.toLowerCase()
    const parts: ReactNode[] = []
    let from = 0
    for (let at = lower.indexOf(words); words && at >= 0; at = lower.indexOf(words, from)) {
        parts.push(shown.slice(from, at))
        parts.push(<mark key={at}>{shown.slice(at, at + words.length)}</mark>)
        from = at + words.length
    }
    parts.push(shown.slice(from))
    return (
        <span className="saya-session-snippet" title={text}>
            {parts}
        </span>
    )
}
