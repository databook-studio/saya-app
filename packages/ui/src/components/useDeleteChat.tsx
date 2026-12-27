import { useCallback, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../primitives'
import type { SayaStore } from '../state/store'
import { hostError } from '../state/worktrees'
import { deleteWords } from './delete-words'
import { useCopyOffer, type Copies, type Copy } from './useCopyOffer'
import type { ChatHost } from './types'
import type { ChatFolder } from './useChatFolders'
import type { LocalStores } from './useLocalStores'

/** The button whose menu is in use: a menu is labelled by the button that opened it. */
const menuButton = (): HTMLElement | null => {
    const menu = document.activeElement?.closest('[role="menu"]')
    const button = menu?.getAttribute('aria-labelledby')
    return button ? document.getElementById(button) : null
}

/** After a menu or dialog has closed and handed focus back. */
const settled = () => new Promise(resolve => setTimeout(resolve))

/** A deleted chat's row takes the focus with it: put it on the list's search box. */
const keepFocus = async () => {
    await settled()
    await settled()
    if (document.activeElement === document.body)
        document.querySelector<HTMLInputElement>('.saya-sidebar .saya-search')?.focus()
}

/** What is needed to clear away a deleted chat. */
export type Gone = Pick<Asking, 'id' | 'folder' | 'copy' | 'removeCopy' | 'removeFiles'>

type Asking = {
    id: string
    title: string
    folder: ChatFolder
    /** The row's button, to give the focus back to. */
    returnTo: HTMLElement | null
    /** The chat's own folder goes with it. */
    removeFiles: boolean
    /** The copy of the project it worked in, if it did. */
    copy?: Copy | undefined
    /** It set reminders, which outlive it. */
    reminds?: boolean
    /** The person asked for that copy to go too. */
    removeCopy?: boolean
    /** Why the engine would not delete it. Absent: not tried yet. */
    refused?: keyof typeof REFUSED
}

const REFUSED = {
    working: {
        description: 'This chat is still working. Deleting it stops the work.',
        confirm: 'Stop it and delete',
    },
    // The engine's reason, when this app sees no work going on in the chat.
    running: {
        description: 'The engine says something is still running in this chat.',
        confirm: 'Close it and delete',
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
    copies: Copies
}): {
    ask: (id: string) => Promise<void>
    cleared: (what: Gone) => Promise<void>
    view: ReactNode
} {
    const { store, local, host, folderOf, titleOf, copies } = options
    const offer = useCopyOffer(store, copies)
    const { meta, memory } = local
    const [asking, setAsking] = useState<Asking>()

    /** What the app removes of its own once the engine has deleted the chat. */
    const cleared = useCallback(
        async (what: Gone) => {
            meta.forget(what.id)
            store.outbox.book.drop(what.id)
            if (memory.getSnapshot().lastSessionId === what.id) memory.setLast(undefined)
            void keepFocus()
            const { cwd } = what.folder
            if (what.copy && what.removeCopy) return offer.remove(cwd)
            if (!what.removeFiles || !host.chatFolders) return
            const left = `The chat is deleted. Its files are still in ${cwd}`
            try {
                const done = await host.chatFolders.remove(cwd)
                if (done !== 'deleted') store.showNote(left)
            } catch (error) {
                store.showNotice(`${left}: ${hostError(error)}`)
            }
        },
        [store, meta, memory, host.chatFolders, offer]
    )

    const remove = useCallback(
        async (what: Asking, force: boolean) => {
            setAsking(undefined)
            const outcome = await store.deleteSession(what.id, force)
            if (outcome === 'running' || outcome === 'unappliedChanges') {
                await settled()
                const turn = store.getSnapshot().sessions[what.id]?.turn.status
                const working = outcome === 'running' && turn && turn !== 'idle'
                return setAsking({ ...what, refused: working ? 'working' : outcome })
            }
            if (outcome === 'deleted') await cleared(what)
        },
        [store, cleared]
    )

    const ask = useCallback(
        async (id: string) => {
            const returnTo = menuButton()
            const title = titleOf(id)
            const folder = await folderOf(id)
            const copy = await offer.look(id, folder.cwd)
            const reminds = await host.reminders?.list().then(
                listing => listing.reminders.some(r => r.chat === id),
                () => false
            )
            const removeFiles = folder.files === 'own'
            const what = { id, title, folder, returnTo, copy, reminds, removeFiles }
            const confirm = host.chatFolders?.confirmRemove
            if (folder.files !== 'own' || !confirm) return setAsking(what)
            let answer
            try {
                answer = await confirm(folder.cwd, title, reminds === true)
            } catch (error) {
                return store.showNotice(hostError(error))
            }
            // A folder with files is asked about by the shell, and that is the one question.
            if (answer === 'empty') return setAsking(what)
            if (answer === 'cancel') return
            await remove({ ...what, removeFiles: answer === 'delete' }, false)
        },
        [titleOf, folderOf, host.chatFolders, host.reminders, store, remove, offer]
    )

    const refused = asking?.refused ? REFUSED[asking.refused] : undefined
    const view = asking && (
        <ConfirmDialog
            key={asking.refused ?? 'ask'}
            title="Delete this chat?"
            description={
                refused?.description ?? deleteWords(asking.folder, asking.copy, asking.reminds)
            }
            detail={asking.title}
            confirmLabel={refused?.confirm ?? 'Delete'}
            danger
            returnTo={asking.returnTo}
            onConfirm={() => void remove(asking, asking.refused !== undefined)}
            onCancel={() => setAsking(undefined)}
        >
            {asking.copy?.offered && !refused && (
                <label className="saya-dialog-choice">
                    <input
                        type="checkbox"
                        checked={asking.removeCopy === true}
                        onChange={e => setAsking({ ...asking, removeCopy: e.target.checked })}
                    />
                    Also remove its copy
                </label>
            )}
        </ConfirmDialog>
    )
    return { ask, cleared, view }
}
