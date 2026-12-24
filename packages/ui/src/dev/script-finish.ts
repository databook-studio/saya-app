import { titleFrom, TURN_USAGE, type Turn } from './script-details'
import type { History } from './script-history'
import type { Ended } from './script-turns'
import type { Wire } from './script-wire'

type Parts = { wire: Wire; turns: Map<string, Turn>; history: History }

/** Ends a turn the way the engine does: names it, titles the chat on its first answer. */
export function finishTurn(
    { wire, turns, history }: Parts,
    sessionId: string,
    asked: string,
    ended: Ended
): unknown {
    turns.delete(sessionId)
    const first = history.turns(sessionId).length === 0
    const messageId = history.add(sessionId, {
        user: asked,
        agent: ended.text,
        ...(ended.edited ? { edited: true } : {}),
    })
    if (first)
        wire.update(sessionId, { sessionUpdate: 'session_info_update', title: titleFrom(asked) })
    return { stopReason: 'end_turn', _meta: { saya: { messageId, turnUsage: TURN_USAGE } } }
}
