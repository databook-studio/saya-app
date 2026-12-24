import { INTRO, OUTRO } from './script-data'
import { USAGE } from './script-details'
import { editCall, planFrame, readFrames, shellFrames } from './script-frames'
import type { History } from './script-history'
import type { Child } from './script-turns'
import type { Wire } from './script-wire'

const text = (t: string) => ({ type: 'text', text: t })
const named = (id: string) => ({ _meta: { saya: { messageId: id } } })

/** What `session/load` replays: each recorded turn, named, or a helper's single exchange. */
export function replayChat(
    wire: Wire,
    history: History,
    children: ReadonlyMap<string, Child>,
    sessionId: string
): void {
    const child = children.get(sessionId)
    const turns = child
        ? [{ id: 'msg-1', user: child.prompt, agent: child.summary, rich: false }]
        : history.turns(sessionId)
    for (const turn of turns) {
        const say = (t: string) =>
            wire.update(sessionId, {
                sessionUpdate: 'agent_message_chunk',
                content: text(t),
                ...named(turn.id),
            })
        wire.update(sessionId, {
            sessionUpdate: 'user_message_chunk',
            content: text(turn.user),
            ...named(turn.id),
        })
        if (!turn.rich) {
            say(turn.agent)
            continue
        }
        // The first chat replays a whole turn, so every region has something to show.
        say(INTRO)
        for (const frame of readFrames()) wire.update(sessionId, frame)
        for (const frame of shellFrames()) wire.update(sessionId, frame)
        wire.update(sessionId, planFrame('completed', 'pending'))
        wire.update(sessionId, { sessionUpdate: 'tool_call', ...editCall('completed') })
        wire.update(sessionId, planFrame('completed', 'completed'))
        wire.update(sessionId, USAGE)
        say(OUTRO)
    }
}
