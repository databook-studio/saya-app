/**
 * A review sends the engine's own long instruction as the turn's message, and the engine replays
 * it as something the person said. Nothing marks it, so it is known by its fixed first and last
 * words, and shown as a short label.
 */
const FIRST = 'Review the working changes in this git workspace.\n'
const LAST = 'if nothing is wrong, say so plainly.'
const GUIDANCE = '\n\nAdditional guidance from the user: '

export const REVIEW_STARTED = 'Review started'

/** The label for a replayed message that is a review's instruction, else `undefined`. */
export function reviewLabel(text: string): string | undefined {
    if (!text.startsWith(FIRST)) return undefined
    const at = text.indexOf(LAST + GUIDANCE)
    if (at >= 0) return `${REVIEW_STARTED}: ${text.slice(at + LAST.length + GUIDANCE.length)}`
    return text.endsWith(LAST) ? REVIEW_STARTED : undefined
}

/** A title the engine cut from that instruction. */
export const reviewTitle = (title: string): boolean =>
    title.startsWith('Review the working changes in this git')
