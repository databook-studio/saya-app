import { useLayoutEffect, useRef } from 'react'
import type { TeamTalk } from '../state/team-talk'

type Props = {
    talk: TeamTalk | undefined
    /** Worker id -> the name its card shows. */
    names: ReadonlyMap<string, string>
    /** The timeline is in view: its newest message counts as read. */
    onSeen: () => void
}

/** Within this many pixels of the end the timeline counts as followed. */
const NEAR_END = 8

/** Words for the two senders that are not workers. */
const FIXED: Record<string, string> = { lead: 'Lead', user: 'You' }

function kindOf(from: string, to: string): 'lead' | 'user' | 'worker' | 'peer' {
    if (from === 'lead') return 'lead'
    if (from === 'user') return 'user'
    return to === 'lead' ? 'worker' : 'peer'
}

const timeOf = (at: string): string => {
    const d = new Date(at)
    return Number.isNaN(d.getTime())
        ? ''
        : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/**
 * Who said what to whom, oldest first. It follows new messages while the person is at the end
 * and stays where they scrolled to otherwise. The person's own words show as soon as they are
 * sent ("Sending"), and a refusal keeps the engine's sentence.
 */
export function MessageTimeline({ talk, names, onSeen }: Props) {
    const ref = useRef<HTMLDivElement>(null)
    const follow = useRef(true)
    const messages = talk?.messages ?? []
    const pending = talk?.pending ?? []
    const lastId = messages.at(-1)?.id
    const name = (id: string) => FIXED[id] ?? names.get(id) ?? id
    const empty = messages.length === 0 && pending.length === 0

    useLayoutEffect(() => {
        const el = ref.current
        if (el && follow.current) el.scrollTop = el.scrollHeight
    }, [messages.length, pending.length])
    useLayoutEffect(() => {
        if (lastId !== undefined) onSeen()
    }, [lastId, onSeen])

    return (
        <div
            ref={ref}
            role="log"
            aria-label="Team messages"
            className="saya-team-timeline"
            onScroll={e => {
                const el = e.currentTarget
                follow.current = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR_END
            }}
        >
            {empty && <p className="saya-empty">No messages yet.</p>}
            <ul className="saya-team-messages">
                {messages.map(m => (
                    <li key={m.id} className="saya-team-msg" data-kind={kindOf(m.from, m.to)}>
                        <div className="saya-team-msg-head">
                            <strong>{`${name(m.from)} → ${name(m.to)}`}</strong>
                            <time dateTime={m.at}>{timeOf(m.at)}</time>
                        </div>
                        <p className="saya-team-msg-text">{m.text}</p>
                    </li>
                ))}
                {pending.map(p => (
                    <li
                        key={p.id}
                        className="saya-team-msg"
                        data-kind="user"
                        data-pending="true"
                        data-failed={p.error === undefined ? undefined : 'true'}
                    >
                        <div className="saya-team-msg-head">
                            <strong>{`You → ${name(p.to)}`}</strong>
                            <span>
                                {p.error === undefined ? 'Sending…' : `Not sent: ${p.error}`}
                            </span>
                        </div>
                        <p className="saya-team-msg-text">{p.text}</p>
                    </li>
                ))}
            </ul>
        </div>
    )
}
