import type { MessageKind } from '@saya/acp-client'
import { REVIEW_STARTED, reviewLabel } from './review-turn'
import { appendText, pushItem } from './session-view'
import type { SessionView } from './types'

export const PLAN_APPROVED = 'Plan approved'

/**
 * The engine echoes history on load; during a live local turn the prompt is already shown.
 * What the person did not type is marked by the engine, and worded here. A review from an
 * engine without the mark (0.5.11) is known by its words.
 */
export function userChunk(
    view: SessionView,
    text: string,
    messageId?: string,
    kind?: MessageKind
): SessionView {
    if (view.turn.status !== 'idle') return view
    const id = messageId ? { messageId } : {}
    if (kind === 'planApproved')
        return pushItem(view, { kind: 'action', text: PLAN_APPROVED, ...id })
    const review = reviewLabel(text) ?? (kind === 'review' ? REVIEW_STARTED : undefined)
    if (review) return pushItem(view, { kind: 'notice', level: 'info', text: review })
    return appendText(view, 'user', text, 'engine', messageId)
}
