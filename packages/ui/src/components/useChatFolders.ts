import type { SessionSummary } from '@saya/acp-client'
import { useCallback, useEffect, useMemo } from 'react'
import type { Place } from '../composer/PlaceControls'
import { savedText } from '../state/chat-folders'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'
import { hostError } from '../state/worktrees'
import { isChatFolder } from '../utils/format'
import { focusMessageBox } from './focus-box'
import type { ChatHost } from './types'
import type { LocalStores } from './useLocalStores'

/** A chat's folder: the person's project, the chat's own, or one it must leave. */
export interface ChatFolder {
    cwd: string
    files: 'project' | 'own' | 'shared' | 'unknown'
}

/** The chat a helper's record belongs to, from the list or as it was opened. */
const parentOf = (chat: SessionSummary | SessionView): string | undefined =>
    'items' in chat ? chat.readOnly?.parentSessionId : chat.parentSessionId

/** What the shell does about chats without a folder: their files, and what deleting one does. */
export function useChatFolders(
    store: SayaStore,
    state: StoreState,
    local: LocalStores,
    host: ChatHost
) {
    const { chatFolders, revealPath } = host
    useEffect(() => store.setChatFolders(chatFolders), [store, chatFolders])
    const on = Boolean(chatFolders && state.chatsRoot)

    const parts = useMemo<Pick<Place, 'onNone' | 'files'>>(
        () =>
            on && chatFolders
                ? {
                      onNone: () => {
                          store.newChatIn('')
                          focusMessageBox()
                      },
                      files: {
                          onShow: revealPath,
                          onSave: folder =>
                              void chatFolders.save(folder).then(
                                  saved => saved && store.showNote(savedText(saved)),
                                  error => store.showNotice(hostError(error))
                              ),
                      },
                  }
                : {},
        [on, chatFolders, revealPath, store]
    )

    const { list, sessions } = state
    const { metaMap } = local
    /** The chat's folder, and whether deleting the chat may take it. */
    const folderOf = useCallback(
        async (id: string): Promise<ChatFolder> => {
            const listed = list.status === 'ready' ? list.items : []
            const cwd = sessions[id]?.cwd ?? listed.find(s => s.sessionId === id)?.cwd ?? ''
            if (!chatFolders || !cwd || !isChatFolder(cwd)) return { cwd, files: 'project' }
            let recorded
            try {
                recorded = await store.chatsIn(cwd)
            } catch {
                // Who else uses the folder is unknown, so nothing in it is removed on a guess.
                return { cwd, files: 'unknown' }
            }
            // Archived chats can be brought back, so they count; deleted ones do not.
            const shared = [...recorded, ...Object.values(sessions)].some(
                other =>
                    other.cwd === cwd &&
                    other.sessionId !== id &&
                    // Its helpers are deleted with it.
                    parentOf(other) !== id &&
                    !metaMap[other.sessionId]?.deleted
            )
            return { cwd, files: shared ? 'shared' : 'own' }
        },
        [list, sessions, metaMap, chatFolders, store]
    )
    /**
     * Before a chat is hidden (the engine cannot delete): its files, if it has a folder of its
     * own that no other chat uses. False when the person chose to keep the chat after all, or
     * the files would not go.
     */
    const releaseFiles = useCallback(
        async (id: string): Promise<boolean> => {
            const { cwd, files } = await folderOf(id)
            if (files === 'unknown')
                store.showNote(`The files are still in ${cwd}: other chats could not be checked.`)
            if (files !== 'own' || !chatFolders) return true
            try {
                const outcome = await chatFolders.remove(cwd)
                if (outcome === 'kept') store.showNote(`The files are still in ${cwd}`)
                return outcome !== 'cancelled'
            } catch (error) {
                store.showNotice(hostError(error))
                return false
            }
        },
        [folderOf, chatFolders, store]
    )
    return { parts, releaseFiles, folderOf }
}
