import { BellRing } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { dueWords } from './words'
import type { RemindersHost, ReminderView } from './types'

type Props = {
    host: RemindersHost
    due: ReminderView[]
    /** Whether the chat it came from can still be opened. */
    canOpen: (chat: string) => boolean
    onOpenChat: (chat: string) => void
    /** A clicked notification: its card takes the focus. */
    focus: { id: string } | undefined
}

export const titleOf = (r: ReminderView) => r.text || 'Timer finished'

const SHOWN = 2

/** What went off and has not been answered, above everything else in the window. */
export function DueCards({ host, due, canOpen, onOpenChat, focus }: Props) {
    const said = useAnnouncement(due)
    const [all, setAll] = useState(false)
    // A clicked notification's card is shown even when it is past the first ones.
    const shown = all || due.findIndex(r => r.id === focus?.id) >= SHOWN ? due : due.slice(0, SHOWN)
    const hidden = due.length - shown.length
    const region = useRef<HTMLDivElement>(null)
    useEffect(() => {
        if (!focus) return
        const cards = region.current?.querySelectorAll<HTMLElement>('[data-reminder]')
        const found = Array.from(cards ?? []).find(c => c.dataset.reminder === focus.id)
        ;(found ?? cards?.[0])?.focus()
    }, [focus, due, all])
    return (
        <>
            {/* Said once when it becomes due; the cards themselves are not a live region. */}
            <p className="saya-sr-only saya-due-said" aria-live="assertive">
                {said}
            </p>
            {due.length > 0 && (
                <div ref={region} className="saya-due" role="region" aria-label="Due reminders">
                    {shown.map(r => (
                        <div
                            key={r.id}
                            className="saya-due-card"
                            role="group"
                            aria-label={`Reminder: ${titleOf(r)}`}
                            data-reminder={r.id}
                            tabIndex={-1}
                        >
                            <BellRing size={16} aria-hidden="true" />
                            <div className="saya-due-text">
                                <p className="saya-due-title">{titleOf(r)}</p>
                                <p className="saya-help">{dueWords(r.due!.at, r.due!.missed)}</p>
                            </div>
                            <div className="saya-due-actions">
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="primary"
                                    onClick={() => void host.done(r.id).catch(() => undefined)}
                                >
                                    Done
                                </button>
                                <button
                                    type="button"
                                    className="saya-btn"
                                    onClick={() => void host.snooze(r.id).catch(() => undefined)}
                                >
                                    Remind me again in 10 minutes
                                </button>
                                {r.chat && canOpen(r.chat) && (
                                    <button
                                        type="button"
                                        className="saya-btn"
                                        onClick={() => onOpenChat(r.chat!)}
                                    >
                                        Open the chat
                                    </button>
                                )}
                            </div>
                        </div>
                    ))}
                    {due.length > SHOWN && (
                        <div className="saya-due-rest">
                            {hidden > 0 && (
                                <button
                                    type="button"
                                    className="saya-btn"
                                    onClick={() => setAll(true)}
                                >
                                    {`Show ${hidden} more`}
                                </button>
                            )}
                            <button
                                type="button"
                                className="saya-btn"
                                onClick={() =>
                                    due.forEach(r => void host.done(r.id).catch(() => undefined))
                                }
                            >
                                Dismiss all
                            </button>
                        </div>
                    )}
                </div>
            )}
        </>
    )
}

/** Words for the ones that have newly become due. */
function useAnnouncement(due: ReminderView[]): string {
    const seen = useRef(new Set<string>())
    const [said, setSaid] = useState('')
    useEffect(() => {
        const fresh = due.filter(r => !seen.current.has(`${r.id}:${r.due!.at}`))
        if (fresh.length === 0) return
        fresh.forEach(r => seen.current.add(`${r.id}:${r.due!.at}`))
        setSaid(
            fresh.length === 1
                ? `Reminder due: ${titleOf(fresh[0]!)}`
                : `${fresh.length} reminders are due`
        )
    }, [due])
    return said
}
