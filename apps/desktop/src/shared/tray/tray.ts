import type { AboutHost, TrayAction, TrayHost } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

/** Emitted by the shell when a menu-bar item needs the chat view; the payload names the item. */
export const EVENT_TRAY = 'tray://action'

const isAction = (value: unknown): value is TrayAction =>
    value === 'new-chat' || value === 'stop-all'

/** The menu-bar icon. The shell draws it; a platform without one just ignores the calls. */
export function createTray(): TrayHost {
    return {
        setState: state => void invoke('tray_set_state', { state }).catch(() => undefined),
        setVisible: visible => void invoke('tray_set_visible', { visible }).catch(() => undefined),
        onAction(handler) {
            let off: (() => void) | undefined
            let stopped = false
            void listen<unknown>(EVENT_TRAY, event => {
                if (isAction(event.payload)) handler(event.payload)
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

interface AppAbout {
    app_version: string
    engine_version: string | null
    engine_commit: string | null
    build: 'debug' | 'release'
    system: string
}

/** The app's own version, the bundled engine's version and commit, and the build type. */
export const appAbout: AboutHost = {
    // A megabyte of licence texts: in its own chunk, loaded when someone asks.
    notices: async () => (await import('../../../THIRD-PARTY-NOTICES.txt?raw')).default,
    async info() {
        const a = await invoke<AppAbout>('app_about')
        return {
            appVersion: a.app_version,
            ...(a.engine_version ? { engineVersion: a.engine_version } : {}),
            ...(a.engine_commit ? { engineCommit: a.engine_commit } : {}),
            build: a.build,
            ...(a.system ? { system: a.system } : {}),
        }
    },
}
