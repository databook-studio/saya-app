import type { SavedPrompt } from '../prompts/model'

const MAX_MATCHES = 8

/**
 * Saved prompts for a draft that is a single slash word: the word starts a word of the name, or
 * the name without its spaces.
 */
export function matchPrompts(draft: string, prompts: readonly SavedPrompt[]): SavedPrompt[] {
    const match = /^\/(\S*)$/.exec(draft)
    if (!match) return []
    const query = (match[1] ?? '').toLowerCase()
    return prompts
        .filter(({ name }) => {
            const words = name.toLowerCase().split(/\s+/)
            return [words.join(''), ...words].some(word => word.startsWith(query))
        })
        .slice(0, MAX_MATCHES)
}
