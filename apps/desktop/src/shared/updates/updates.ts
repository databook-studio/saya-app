import type { UpdatesHost } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'

interface Check {
    configured: boolean
    update: { version: string; notes_url: string | null } | null
}

/** The shell's updater: the page names nothing, it only says when. */
export const appUpdates: UpdatesHost = {
    async check() {
        const { configured, update } = await invoke<Check>('update_check')
        if (!configured) return { configured: false }
        if (!update) return { configured: true }
        const { version, notes_url: notesUrl } = update
        return { configured: true, offer: { version, ...(notesUrl ? { notesUrl } : {}) } }
    },
    download: () => invoke('update_download'),
    install: () => invoke<boolean>('update_install'),
}
