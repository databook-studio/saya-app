import { useEffect, useMemo, useState } from 'react'
import type { SayaStore } from '../state/store'
import type { ChatHost } from '../components/types'
import { declaresReminders } from '../state/questions'
import { waitingFirst } from './answers'
import { DueCards } from './DueCards'
import { remindersLogFor } from './log'
import { RemindersDialog } from './RemindersDialog'
import { useReminders } from './useReminders'

/** The parts of the shell that are about reminders; all absent without an app that keeps them. */
export function useShellReminders(
    { reminders: host, reach, engine }: ChatHost,
    store: SayaStore,
    /** The chats that can still be opened. */
    known: ReadonlySet<string>
) {
    const client = store.client
    const { listing, refresh } = useReminders(host)
    const [open, setOpen] = useState(false)
    const [focus, setFocus] = useState<{ id: string }>()
    useEffect(() => host?.onOpen?.(id => setFocus({ id })), [host])
    const log = remindersLogFor(client)
    const cards = useMemo(() => ({ log, host, listing }), [log, host, listing])
    const reminders = listing?.reminders ?? []
    // A reminder's chat may be pages back: read on, so that it can still be opened.
    const unlisted = reminders.some(r => r.chat && !known.has(r.chat))
    useEffect(() => {
        if (unlisted) void store.loadEveryChat()
    }, [unlisted, known, store])
    return {
        cards,
        /** For the sidebar. */
        entry: host
            ? { count: waitingFirst(reminders).length, onOpen: () => setOpen(true) }
            : undefined,
        view: host && (
            <>
                <DueCards
                    host={host}
                    due={reminders.filter(r => r.due)}
                    canOpen={chat => known.has(chat)}
                    onOpenChat={chat => void store.openSession(chat)}
                    focus={focus}
                />
                {open && (
                    <RemindersDialog
                        host={host}
                        listing={listing}
                        refresh={refresh}
                        reach={reach}
                        model={
                            client.capabilities?.saya.reminders && {
                                allowed: listing?.modelMay ?? false,
                                onChange: on => void host.allowModel(on).then(refresh, refresh),
                                restart: declaresReminders(client) ? undefined : engine?.restart,
                            }
                        }
                        onClose={() => setOpen(false)}
                    />
                )}
            </>
        ),
    }
}
