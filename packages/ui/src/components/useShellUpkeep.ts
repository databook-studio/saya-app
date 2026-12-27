import { useEffect } from 'react'
import type { OwnService } from '../providers/own-service'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import type { ChatHost } from './types'
import { useBackgroundAlerts } from './useBackgroundAlerts'
import { useKeepAwake } from './useKeepAwake'
import type { LocalStores } from './useLocalStores'
import { useNewChatDefaults } from './useNewChatDefaults'
import { useRestore } from './useRestore'

type Alerts = Parameters<typeof useBackgroundAlerts>[0]

type Options = {
    store: SayaStore
    state: StoreState
    local: LocalStores
    host: ChatHost
    workspace: string | undefined
    folder: string
    service: OwnService | undefined
    needsYou: Alerts['needsYou']
    asking: Alerts['asking']
    titleOf: Alerts['titleOf']
    alsoVisible: Alerts['alsoVisible']
    openChats: readonly { turn: { status: string } }[]
}

/**
 * What the shell keeps up while it is open, with nothing to draw: the last chat reopened, the
 * system told of background chats and kept awake, and the folder in view made known.
 */
export function useShellUpkeep(options: Options) {
    const { store, state, local, host, workspace, folder, service, openChats } = options
    const { prefs } = local
    useNewChatDefaults(store, prefs)
    useRestore({
        store,
        state,
        memory: local.memory,
        remembered: local.remembered,
        loaded: local.loaded,
        folders: host.chatFolders !== undefined,
        enabled: prefs.restoreLastChat,
    })
    useBackgroundAlerts({
        host,
        activeId: state.activeId,
        sessions: state.sessions,
        needsYou: options.needsYou,
        asking: options.asking,
        titleOf: options.titleOf,
        alsoVisible: options.alsoVisible,
        notifications: prefs.notifications,
    })
    useKeepAwake(
        host,
        openChats.some(c => c.turn.status !== 'idle'),
        prefs.keepAwake
    )
    useEffect(() => {
        if (workspace) local.memory.visit(workspace)
    }, [workspace, local.memory])
    useEffect(() => {
        if (service) local.settings.update({ ownService: service })
    }, [service, local.settings])
    useEffect(() => {
        if (folder) void host.requestWorkspace?.(folder)
    }, [host, folder])
    useEffect(() => host.onNotificationOpen?.(id => void store.openSession(id)), [host, store])
}
