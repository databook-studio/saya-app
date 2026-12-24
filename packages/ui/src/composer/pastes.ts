import type { PromptBlock } from '@saya/acp-client'
import { MAX_PROMPT_BYTES } from '../state/limits'

/** Pasted text longer than this becomes a chip instead of filling the box. */
export const LARGE_PASTE_CHARS = 2000
/** How many pasted texts can wait for one message. */
export const MAX_PASTES = 5

export const isLargePaste = (text: string): boolean => text.length > LARGE_PASTE_CHARS

const bytes = (text: string) => new TextEncoder().encode(text).length

/** The pasted text as one block after the message: labelled, and otherwise untouched. */
export function pasteBlock(text: string): PromptBlock {
    return { type: 'text', text: `Pasted text (${text.length} characters):\n\n${text}` }
}

/** What the chip says: its size, never its content. */
export const pasteLabel = (text: string): string =>
    `Pasted text · ${(text.length / 1000).toFixed(1)}k characters`

/**
 * Why one more pasted text cannot be added, or undefined when it can. The engine refuses a
 * whole prompt over its limit, so the message, the waiting pastes and the new one count together.
 */
export function pasteRefusal(
    pastes: readonly string[],
    draft: string,
    next: string
): string | undefined {
    if (pastes.length >= MAX_PASTES) return `You can add up to ${MAX_PASTES} pasted texts.`
    const total = [draft, next, ...pastes].reduce((sum, text) => sum + bytes(text), 0)
    return total > MAX_PROMPT_BYTES ? 'That would make the message too large to send.' : undefined
}
