import type { TeamMessage } from '@saya/acp-client'

/** The newest messages a chat keeps. */
export const MAX_TALK = 200
/** Failed sends kept in view, so a long run of refusals cannot grow the state. */
const MAX_PENDING = 20

/** A message the person sent that the engine has not reported back yet (or refused). */
export interface PendingMessage {
    id: string
    to: string
    text: string
    /** The engine's sentence when it refused the message. */
    error?: string
}

/** What a chat's team said: the messages, the person's pending ones, and how far they were read. */
export interface TeamTalk {
    messages: readonly TeamMessage[]
    pending: readonly PendingMessage[]
    /** The id of the newest message the person has seen in the timeline. */
    seen: string | undefined
}
export type TalkMap = Readonly<Record<string, TeamTalk>>

export const emptyTalk: TeamTalk = { messages: [], pending: [], seen: undefined }

const time = (m: TeamMessage): number => {
    const t = Date.parse(m.at)
    return Number.isNaN(t) ? 0 : t
}

const put = (talk: TalkMap, sessionId: string, next: Partial<TeamTalk>): TalkMap => ({
    ...talk,
    [sessionId]: { ...(talk[sessionId] ?? emptyTalk), ...next },
})

/** Union by id, oldest first (ties keep arrival order), cut to the newest MAX_TALK. */
function merged(have: readonly TeamMessage[], add: readonly TeamMessage[]): TeamMessage[] {
    const known = new Set(have.map(m => m.id))
    const fresh = add.filter((m, i) => !known.has(m.id) && add.findIndex(x => x.id === m.id) === i)
    if (fresh.length === 0) return [...have]
    return [...have, ...fresh].sort((a, b) => time(a) - time(b)).slice(-MAX_TALK)
}

/** A live message. One from the person settles their oldest matching pending message. */
export function withMessage(talk: TalkMap, sessionId: string, message: TeamMessage): TalkMap {
    const cur = talk[sessionId] ?? emptyTalk
    const isNew = !cur.messages.some(m => m.id === message.id)
    const messages = merged(cur.messages, [message])
    let pending = cur.pending
    if (isNew && message.from === 'user') {
        const at = pending.findIndex(
            p => p.error === undefined && p.to === message.to && p.text === message.text
        )
        if (at >= 0) pending = pending.filter((_, i) => i !== at)
    }
    return put(talk, sessionId, { messages, pending })
}

/** What `_saya/team/messages` returned, joined with what arrived live. */
export function withMessages(
    talk: TalkMap,
    sessionId: string,
    list: readonly TeamMessage[]
): TalkMap {
    return put(talk, sessionId, { messages: merged(talk[sessionId]?.messages ?? [], list) })
}

export function withPending(talk: TalkMap, sessionId: string, p: PendingMessage): TalkMap {
    const pending = [...(talk[sessionId]?.pending ?? []), p]
    return put(talk, sessionId, { pending: pending.slice(-MAX_PENDING) })
}

/** The engine refused: the message stays in the timeline with its sentence. */
export function failPending(talk: TalkMap, sessionId: string, id: string, error: string): TalkMap {
    const pending = (talk[sessionId]?.pending ?? []).map(p => (p.id === id ? { ...p, error } : p))
    return put(talk, sessionId, { pending })
}

/** The timeline was looked at: everything up to its newest message is read. */
export function markSeen(talk: TalkMap, sessionId: string): TalkMap {
    const last = talk[sessionId]?.messages.at(-1)?.id
    return last === talk[sessionId]?.seen ? talk : put(talk, sessionId, { seen: last })
}

/** Messages a worker wrote since the timeline was last seen. */
export function unreadFor(talk: TeamTalk | undefined, workerId: string): number {
    if (!talk) return 0
    const at = talk.seen === undefined ? -1 : talk.messages.findIndex(m => m.id === talk.seen)
    return talk.messages.slice(at + 1).filter(m => m.from === workerId).length
}
