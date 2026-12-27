import type { SpendingStop, StopGuard } from '@saya/acp-client'
import { stopText } from '../spending/words'
import { PAUSED } from './engine-words'
import { pushItem } from './session-view'
import type { SessionView } from './types'

/** The engine's words for a pause, which can come after its answer said the same. */
export function repeatsPause(view: SessionView, text: string): boolean {
    const last = view.items.at(-1)
    const paused = last?.kind === 'notice' && Boolean(last.limit ?? last.resume)
    return paused && view.turn.status === 'idle' && !view.load && /^(Paused|stopped): /.test(text)
}

/**
 * The engine writes why it paused into the reply, as its last piece of text, and names the
 * reason on the answer. That piece is taken out again and the app says the reason itself.
 */
export function pausedTurn(
    view: SessionView,
    guard: StopGuard,
    spending?: SpendingStop
): SessionView {
    const said = view.lastSaid
    let at = view.items.length - 1
    while (at >= 0 && view.items[at]!.kind !== 'agent') at -= 1
    const reply = view.items[at]
    let items = view.items
    if (said && reply?.kind === 'agent' && reply.text.endsWith(said)) {
        const rest = reply.text.slice(0, -said.length)
        items = items.flatMap((item, i) =>
            i !== at ? [item] : rest.trim() ? [{ ...reply, text: rest }] : []
        )
    }
    return pushItem(
        { ...view, items, lastSaid: undefined },
        spending
            ? { kind: 'notice', level: 'info', text: stopText(spending), limit: spending }
            : { kind: 'notice', level: 'info', ...PAUSED[guard] }
    )
}
