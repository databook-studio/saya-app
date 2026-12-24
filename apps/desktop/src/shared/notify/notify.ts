import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { isPermissionGranted, requestPermission } from '@tauri-apps/plugin-notification'
import type { ChatHost } from '@saya/ui'

/** Emitted by the shell when the user clicks a notification; the payload is the chat id it carried. */
export const EVENT_NOTIFICATION_OPEN = 'notification://open'

const MAX_ID = 200

type Notifier = Pick<ChatHost, 'notify' | 'setBadge' | 'onNotificationOpen'>

/**
 * Native notifications and the dock badge. The shell shows each notification with the chat id
 * attached and reports a click with that id, so the right chat opens. Asks for notification
 * permission once, at the first need.
 */
export function createNotifier(): Notifier {
    let allowed: Promise<boolean> | undefined
    const permitted = () =>
        (allowed ??= (async () =>
            (await isPermissionGranted()) || (await requestPermission()) === 'granted')().catch(
            () => false
        ))
    return {
        notify({ title, body, sessionId }) {
            void permitted().then(ok => {
                if (ok)
                    void invoke('notify_chat', { title, body, sessionId }).catch(() => undefined)
            })
        },
        setBadge(count) {
            void invoke('app_set_badge', { count }).catch(() => undefined)
        },
        onNotificationOpen(handler) {
            let off: (() => void) | undefined
            let stopped = false
            void listen<unknown>(EVENT_NOTIFICATION_OPEN, event => {
                const id = event.payload
                if (typeof id === 'string' && id !== '' && id.length <= MAX_ID) handler(id)
            })
                .then(unlisten => (stopped ? unlisten() : (off = unlisten)))
                .catch(() => undefined)
            return () => {
                stopped = true
                off?.()
            }
        },
    }
}
