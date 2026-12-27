import { appStore } from '@/shared/app-data'
import { chatFolders } from '@/shared/chats'
import { createHost, requestWorkspace, type ChatHost } from '@/shared/host'
import { engineFacts } from '@/shared/host/engine'
import { providerKeys } from '@/shared/host/provider-keys'
import { createNotifier } from '@/shared/notify'
import { reachHost } from '@/shared/reach'
import { reminderHost } from '@/shared/reminders'
import { appAbout, createTray } from '@/shared/tray'
import { appUpdates } from '@/shared/updates'

/** The native host plus the app's own saved state and notifications. */
export function createAppHost(restart: () => void): ChatHost {
    return {
        ...createHost(),
        metadata: appStore('chat-meta'),
        memory: appStore('app-state'),
        settings: appStore('settings'),
        prompts: appStore('prompts'),
        drafts: appStore('drafts'),
        engine: { ...engineFacts, restart },
        about: appAbout,
        updates: appUpdates,
        tray: createTray(),
        reach: reachHost,
        providerKeys,
        reminders: reminderHost,
        chatFolders,
        ...createNotifier(),
        requestWorkspace,
    }
}
