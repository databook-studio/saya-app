import type { PromptBlock } from '@saya/acp-client'

/** An @word being typed: where it starts and what follows the @. */
export interface ActiveMention {
    start: number
    query: string
}

/** The @word that ends at the caret, if the @ starts a word. */
export function activeMention(text: string, caret: number): ActiveMention | undefined {
    const match = /(^|\s)@([^\s@]*)$/.exec(text.slice(0, caret))
    if (!match) return undefined
    const query = match[2] ?? ''
    return { start: caret - query.length - 1, query }
}

/** The text without the typed @word (and the space that led it, when one follows). */
export function dropMention(
    text: string,
    mention: ActiveMention,
    caret: number
): { text: string; caret: number } {
    const before = text.slice(0, mention.start)
    const after = text.slice(caret)
    const joined =
        before.endsWith(' ') && after.startsWith(' ') ? before + after.slice(1) : before + after
    return { text: joined, caret: before.length }
}

const encode = (segment: string) =>
    /^[A-Za-z]:$/.test(segment) ? segment : encodeURIComponent(segment)

/** A `file://` URI for a path relative to the working folder; undefined if it would leave it. */
export function fileUri(cwd: string, relative: string): string | undefined {
    if (relative.startsWith('/') || relative.startsWith('\\')) return undefined
    const parts: string[] = []
    for (const part of relative.split(/[\\/]/)) {
        if (part === '' || part === '.') continue
        if (part === '..') return undefined
        parts.push(part)
    }
    if (parts.length === 0) return undefined
    const root = cwd.split(/[\\/]/).filter(Boolean)
    const path = [...root, ...parts].map(encode).join('/')
    // The engine reads what follows `file://` as a path: a drive stands first, and a share
    // keeps its two slashes.
    if (/^[A-Za-z]:/.test(cwd)) return `file://${path}`
    return cwd.startsWith('\\\\') ? `file:////${path}` : `file:///${path}`
}

/** The prompt block that makes the engine read a mentioned file. The UI never reads it. */
export function mentionBlock(cwd: string, relative: string): PromptBlock | undefined {
    const uri = fileUri(cwd, relative)
    if (!uri) return undefined
    const name = relative.split(/[\\/]/).filter(Boolean).pop() ?? relative
    return { type: 'resource_link', uri, name }
}
