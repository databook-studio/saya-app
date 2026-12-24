import type { TranscriptItem } from '../state/types'

/** Where the user is in the chat's previous prompts: 0 is the newest, -1 is "not recalling". */
export interface RecallState {
    index: number
    /** The prompt last put in the composer; an edit of it ends the recall. */
    shown: string | undefined
}

export const NO_RECALL: RecallState = { index: -1, shown: undefined }

/** This chat's prompts, oldest first, without blanks or the same prompt twice in a row. */
export function promptsOf(items: readonly TranscriptItem[] | undefined): string[] {
    const out: string[] = []
    for (const item of items ?? []) {
        if (item.kind !== 'user') continue
        const text = item.text.trim()
        if (text && out[out.length - 1] !== text) out.push(text)
    }
    return out
}

/**
 * Arrow up/down in an empty or untouched composer. Undefined means "not for history": the key
 * keeps its normal meaning (moving the caret).
 */
export function recall(
    prompts: readonly string[],
    state: RecallState,
    value: string,
    direction: 'up' | 'down'
): { state: RecallState; value: string } | undefined {
    if (prompts.length === 0) return undefined
    if (value !== '' && value !== state.shown) return undefined
    if (direction === 'up') {
        const index = Math.min(state.index + 1, prompts.length - 1)
        const shown = prompts[prompts.length - 1 - index]!
        return { state: { index, shown }, value: shown }
    }
    if (state.index < 0) return undefined
    if (state.index === 0) return { state: NO_RECALL, value: '' }
    const index = state.index - 1
    const shown = prompts[prompts.length - 1 - index]!
    return { state: { index, shown }, value: shown }
}
