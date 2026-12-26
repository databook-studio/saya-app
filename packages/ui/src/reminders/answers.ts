/** Answers `_saya/reminder`: the model's way to the list the app keeps. */
import type { ReminderEntry, ReminderHandler } from '@saya/acp-client'
import { requestKey, type ReminderLog } from './log'
import type { RemindersHost, ReminderView } from './types'

const OFF = 'Reminders set by the model are turned off in SAYA.'

const entry = (view: ReminderView): ReminderEntry => ({
    id: view.id,
    text: view.text,
    kind: view.kind,
    nextAt: view.nextAt ?? '',
    ...(view.repeat ? { repeat: view.repeat } : {}),
})

/** The app's refusals arrive as `{ message }`. */
export function sentenceOf(error: unknown): string {
    const message = (error as { message?: unknown } | null)?.message
    return typeof message === 'string' && message ? message : 'SAYA could not do that.'
}

export const waitingFirst = (list: readonly ReminderView[]): ReminderView[] =>
    list
        .filter(r => r.nextAt !== undefined)
        .sort((a, b) => (a.remainingMs ?? 0) - (b.remainingMs ?? 0))

export function reminderAnswers(
    host: RemindersHost,
    /** Read at each request: the setting can be turned off while the engine runs. */
    enabled: () => Promise<boolean>,
    log: ReminderLog
): ReminderHandler {
    return async request => {
        if (!(await enabled())) return { refused: OFF }
        const { sessionId, action } = request
        const note = { sessionId, key: requestKey(request) }
        try {
            if (action === 'list') {
                const { reminders, now } = await host.listFor(sessionId)
                return { reminders: waitingFirst(reminders).map(entry), now }
            }
            if (action === 'cancel') {
                const id = request.id ?? ''
                const found = (await host.listFor(sessionId)).reminders.find(r => r.id === id)
                const cancelled = await host.cancelFor(sessionId, id)
                if (cancelled && found) {
                    log.add({ ...note, action: 'cancel', item: entry(found) })
                }
                return { cancelled }
            }
            const { text, inSeconds, at, repeat } = request
            const wish = {
                ...(text !== undefined ? { text } : {}),
                ...(inSeconds !== undefined ? { inSeconds } : {}),
                ...(at !== undefined ? { at } : {}),
                ...(repeat !== undefined ? { repeat } : {}),
            }
            const reminder = entry(await host.add(wish, sessionId, true))
            log.add({ ...note, action: 'set', item: reminder })
            const { now } = await host.list()
            return { reminder, now }
        } catch (error) {
            return { refused: sentenceOf(error) }
        }
    }
}
