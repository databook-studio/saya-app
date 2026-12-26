import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import type { RemindersHost } from '@saya/ui'

/** Emitted by the shell when the list changes. */
const EVENT_CHANGED = 'reminders://changed'
/** Emitted when a reminder's notification is clicked; the payload is its id, or empty for several. */
const EVENT_OPEN = 'reminder://open'
const MAX_ID = 64

/** Listens until the returned function is called, which may be before listening has begun. */
function hear(name: string, handler: (payload: unknown) => void, ready?: () => void) {
    let off: (() => void) | undefined
    let stopped = false
    void listen<unknown>(name, event => handler(event.payload))
        .then(unlisten => {
            if (stopped) return unlisten()
            off = unlisten
            ready?.()
        })
        .catch(() => undefined)
    return () => {
        stopped = true
        off?.()
    }
}

/** The shell's timers and reminders. It owns the list and the clock. */
export const reminderHost: RemindersHost = {
    list: () => invoke('reminders_list'),
    add: (wish, chat, byModel = false) =>
        invoke('reminders_add', { wish, chat: chat ?? null, byModel }),
    cancel: id => invoke('reminders_cancel', { id }),
    listFor: chat => invoke('reminders_chat_list', { chat }),
    cancelFor: (chat, id) => invoke('reminders_chat_cancel', { chat, id }),
    allowModel: on => invoke('reminders_allow_model', { allowed: on }),
    done: id => invoke('reminders_done', { id }),
    snooze: id => invoke('reminders_snooze', { id }),
    // Once more when listening starts: something may have changed before it did.
    onChange: handler => hear(EVENT_CHANGED, () => handler(), handler),
    onOpen: handler =>
        hear(EVENT_OPEN, id => {
            if (typeof id === 'string' && id.length <= MAX_ID) handler(id)
        }),
}
