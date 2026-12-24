import type { ChatHost, EngineHost, Persistence } from '../src'

/** A value kept in the browser's localStorage under one key: the playground's "app data". */
export function localStore(key: string): Persistence<object> {
    return {
        load: async () => {
            const text = window.localStorage.getItem(key)
            return text ? (JSON.parse(text) as unknown) : undefined
        },
        save: async value => window.localStorage.setItem(key, JSON.stringify(value)),
    }
}

/** An in-memory store, for the demos that must start from nothing. */
export function memoryStore(start?: object): Persistence<object> {
    let kept = start
    return { load: async () => kept, save: async value => void (kept = value) }
}

/** Browser notifications and the tab title as the badge. Both are skipped where unavailable. */
export function browserAlerts(): Pick<ChatHost, 'notify' | 'setBadge' | 'onNotificationOpen'> {
    const handlers = new Set<(sessionId: string) => void>()
    return {
        notify({ title, body, sessionId }) {
            if (typeof Notification === 'undefined') return
            if (Notification.permission === 'default') void Notification.requestPermission()
            if (Notification.permission !== 'granted') return
            const note = new Notification(title, { body })
            note.onclick = () => handlers.forEach(handler => handler(sessionId))
        },
        setBadge(count) {
            document.title = count > 0 ? `(${count}) SAYA UI playground` : 'SAYA UI playground'
            void navigator.setAppBadge?.(count > 0 ? count : undefined)
        },
        onNotificationOpen(handler) {
            handlers.add(handler)
            return () => void handlers.delete(handler)
        },
    }
}

/** The Engine page of Settings without an engine process: fixed facts and a no-op restart. */
export function fakeEngineHost(): EngineHost {
    return {
        info: async () => ({ path: '/playground/saya', args: ['acp'] }),
        diagnostics: async () => ({
            running: true,
            generation: 1,
            stderr: ['playground: the engine is scripted, no process runs'],
            lastExit: null,
        }),
        restart: () => undefined,
    }
}
