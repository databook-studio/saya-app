import { useCallback, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../primitives'
import type { SayaStore } from '../state/store'
import { hostError } from '../state/worktrees'
import { deleteWords } from './delete-words'
import type { ChatHost } from './types'
import type { ChatFolder } from './useChatFolders'
import type { LocalStores } from './useLocalStores'

type Asking = {
    id: string
    title: string
    folder: ChatFolder
    /** The chat's own folder goes with it. */
    removeFiles: boolean
    /** Why the engine would not delete it. Absent: not tried yet. */
    refused?: 'running' | 'unappliedChanges'
}

const REFUSED = {
    running: {
        description: 'This chat is still working. Deleting it stops the work.',
        confirm: 'Stop it and delete',
    },
    unappliedChanges: {
        description: 'Workers in this chat made changes that were not applied.',
        confirm: 'Delete anyway, the workers’ changes are lost',
    },
}

/**
 * Deleting a saved chat where the engine can: one question, then the engine, and only when it
 * has deleted the chat are the app's own traces of it removed.
 */
export function useDeleteChat(options: {
    store: SayaStore
    local: LocalStores
    host: ChatHost
    folderOf: (id: string) => Promise<ChatFolder>
    titleOf: (id: string) => string
    isCopy: (cwd: string) => boolean
}): { ask: (id: string) => Promise<void>; view: ReactNode } {
    const { store, local, host, folderOf, titleOf, isCopy } = options
    const { meta, memory } = local
    const [asking, setAsking] = useState<Asking>()

    const remove = useCallback(
        async (what: Asking, force: boolean) => {
            setAsking(undefined)
            const outcome = await store.deleteSession(what.id, force)
            if (outcome === 'running' || outcome === 'unappliedChanges')
                return setAsking({ ...what, refused: outcome })
            if (outcome !== 'deleted') return
            meta.forget(what.id)
            store.outbox.book.drop(what.id)
            if (memory.getSnapshot().lastSessionId === what.id) memory.setLast(undefined)
            const { cwd } = what.folder
            if (!what.removeFiles || !host.chatFolders) return
            const left = `The chat is deleted. Its files are still in ${cwd}`
            try {
                const done = await host.chatFolders.remove(cwd)
                if (done !== 'deleted') store.showNote(left)
            } catch (error) {
                store.showNotice(`${left}: ${hostError(error)}`)
            }
        },
        [store, meta, memory, host.chatFolders]
    )

    const ask = useCallback(
        async (id: string) => {
            const title = titleOf(id)
            const folder = await folderOf(id)
            const what = { id, title, folder, removeFiles: folder.files === 'own' }
            const confirm = host.chatFolders?.confirmRemove
            if (folder.files !== 'own' || !confirm) return setAsking(what)
            let answer
            try {
                answer = await confirm(folder.cwd)
            } catch (error) {
                return store.showNotice(hostError(error))
            }
            // A folder with files is asked about by the shell, and that is the one question.
            if (answer === 'empty') return setAsking(what)
            if (answer === 'cancel') return
            await remove({ ...what, removeFiles: answer === 'delete' }, false)
        },
        [titleOf, folderOf, host.chatFolders, store, remove]
    )

    const refused = asking?.refused ? REFUSED[asking.refused] : undefined
    const view = asking && (
        <ConfirmDialog
            key={asking.refused ?? 'ask'}
            title="Delete this chat?"
            description={
                refused?.description ?? deleteWords(asking.folder, isCopy(asking.folder.cwd))
            }
            detail={asking.title}
            confirmLabel={refused?.confirm ?? 'Delete'}
            danger
            onConfirm={() => void remove(asking, asking.refused !== undefined)}
            onCancel={() => setAsking(undefined)}
        />
    )
    return { ask, view }
}
