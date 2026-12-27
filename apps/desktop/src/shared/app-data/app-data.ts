import type { Persistence } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'

/** The files the shell keeps in the app data folder. The shell accepts no other name. */
export type StoreName = 'chat-meta' | 'app-state' | 'settings' | 'drafts' | 'prompts'

/**
 * One of the app's own saved objects, through the shell's two fixed commands. What comes back
 * is unvalidated here; the chat shell validates it on the way in.
 */
export function appStore<T extends object>(name: StoreName): Persistence<T> {
    return {
        async load() {
            const text = await invoke<string | null>('app_store_load', { name })
            return text ? (JSON.parse(text) as unknown) : undefined
        },
        async save(value) {
            await invoke('app_store_save', { name, json: JSON.stringify(value) })
        },
    }
}
