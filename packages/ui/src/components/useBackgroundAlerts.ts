import { useEffect, useRef } from 'react'
import { alertInput, needingYou, newAlerts, type AlertInput } from '../state/alerts'
import type { SessionView } from '../state/types'
import { baseName } from '../utils/format'
import type { ChatHost } from './types'

const MAX_PER_CHANGE = 3

/**
 * Tells the user about chats they are not looking at: a native notification when one finishes
 * or asks for approval, and the app badge with how many need them. It only reports; the
 * approval itself stays pending until the user opens the chat and answers.
 */
export function useBackgroundAlerts(args: {
    host: ChatHost
    activeId: string | undefined
    sessions: Record<string, SessionView>
    needsYou: ReadonlySet<string>
    /** The chats in `needsYou` that hold a question rather than an approval. */
    asking?: ReadonlySet<string>
    titleOf: (sessionId: string) => string
    /** A second chat in view (split view): it counts as seen. */
    alsoVisible?: string
    /** The user's notification setting. The badge still counts either way. */
    notifications?: boolean
}): void {
    const { host, activeId, sessions, needsYou, asking, titleOf, alsoVisible } = args
    const { notifications = true } = args
    const previous = useRef<AlertInput | undefined>(undefined)
    const badge = useRef<number | undefined>(undefined)
    const title = useRef(titleOf)
    const notify = useRef(notifications)
    useEffect(() => {
        title.current = titleOf
        notify.current = notifications
    })
    useEffect(() => {
        const next = alertInput(activeId, sessions, needsYou, alsoVisible, asking)
        const before = previous.current ?? { ...next, unread: {}, needsYou: new Set<string>() }
        previous.current = next
        // Turning notifications off still moves the baseline, so nothing is replayed later.
        const alerts = notify.current ? newAlerts(before, next).slice(0, MAX_PER_CHANGE) : []
        for (const alert of alerts) {
            const cwd = sessions[alert.sessionId]?.cwd ?? ''
            const what =
                alert.kind === 'approval'
                    ? 'Needs your approval'
                    : alert.kind === 'question'
                      ? 'Has a question for you'
                      : alert.outcome === 'failed'
                        ? 'Stopped with an error'
                        : 'Finished'
            host.notify?.({
                title: title.current(alert.sessionId),
                body: cwd ? `${baseName(cwd)} · ${what}` : what,
                sessionId: alert.sessionId,
            })
        }
        const count = needingYou(next).length
        if (badge.current !== count) {
            badge.current = count
            host.setBadge?.(count)
        }
    }, [host, activeId, sessions, needsYou, asking, alsoVisible])
}
