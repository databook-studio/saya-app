import type { SessionView } from './types'

/** What the sidebar shows next to a chat. `idle` shows nothing. */
export type ChatStatus = 'idle' | 'running' | 'needs_you' | 'unread' | 'failed' | 'stopped'

/** Text for every non-idle status: the tooltip and the screen-reader label. */
export const STATUS_LABEL: Record<Exclude<ChatStatus, 'idle'>, string> = {
    running: 'Running',
    needs_you: 'Needs you',
    unread: 'Finished, not yet viewed',
    failed: 'Failed, not yet viewed',
    stopped: 'Stopped, not yet viewed',
}

/**
 * Derived from the session's own state, never stored. A chat in view needs no badge beyond
 * "running": its approval card and transcript are already on screen.
 */
export function chatStatus(
    view: SessionView | undefined,
    { needsYou, active }: { needsYou: boolean; active: boolean }
): ChatStatus {
    if (needsYou && !active) return 'needs_you'
    if (view && view.turn.status !== 'idle') return 'running'
    if (active || !view?.unread) return 'idle'
    return view.unread === 'done' ? 'unread' : view.unread
}
