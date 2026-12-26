import { useCallback, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../primitives'
import type { SayaStore } from '../state/store'
import type { DeleteOutcome } from '../state/store-sessions'
import { hostError } from '../state/worktrees'
import type { ChatHost } from './types'
import type { ChatFolder } from './useChatFolders'
import type { Gone } from './useDeleteChat'

const WHY: Record<Exclude<DeleteOutcome, 'deleted'>, string> = {
    running: 'the engine says something is still running in it.',
    unappliedChanges: 'its workers made changes that were not applied.',
    unfinished: 'its delete did not finish.',
    failed: 'it could not be deleted.',
}

/**
 * Every archived chat at once, by the rules of deleting one: nothing forced, a folder with
 * files asked about, copies of projects left. It stops at the first that does not go.
 */
export function useDeleteArchived(options: {
    store: SayaStore
    host: ChatHost
    /** The archived chats, once every saved chat has been listed. */
    archived: () => Promise<string[]>
    folderOf: (id: string) => Promise<ChatFolder>
    titleOf: (id: string) => string
    cleared: (what: Gone) => Promise<void>
}): { ask: () => Promise<void>; view: ReactNode } {
    const { store, host, archived, folderOf, titleOf, cleared } = options
    const [ids, setIds] = useState<string[]>([])

    const ask = useCallback(async () => {
        try {
            setIds(await archived())
        } catch (error) {
            store.showNotice(hostError(error))
        }
    }, [archived, store])

    const run = async () => {
        const all = ids
        setIds([])
        let done = 0
        const stop = (id: string, why: string) => {
            const count = `${done} deleted, ${all.length - done} still there.`
            store.showNotice(`${count} “${titleOf(id)}” was not deleted: ${why}`)
        }
        for (const id of all) {
            try {
                const folder = await folderOf(id)
                let removeFiles = folder.files === 'own'
                const confirm = host.chatFolders?.confirmRemove
                if (removeFiles && confirm) {
                    const reminds = await host.reminders?.list().then(
                        listing => listing.reminders.some(r => r.chat === id),
                        () => false
                    )
                    const answer = await confirm(folder.cwd, titleOf(id), reminds === true)
                    if (answer === 'cancel') return stop(id, 'you cancelled.')
                    removeFiles = answer !== 'keep'
                }
                const outcome = await store.deleteSession(id)
                if (outcome !== 'deleted') return stop(id, WHY[outcome])
                await cleared({ id, folder, removeFiles })
                done += 1
            } catch (error) {
                return stop(id, hostError(error))
            }
        }
    }

    const one = ids.length === 1
    const chats = one ? 'chat' : 'chats'
    const view = ids.length > 0 && (
        <ConfirmDialog
            title="Delete all archived chats?"
            description={`${ids.length} archived ${chats} and ${one ? 'its' : 'their'} history are deleted for good. Files in project folders, copies of projects and reminders those chats set stay. For a chat without a folder that holds files, SAYA asks about them.`}
            confirmLabel={`Delete ${ids.length} ${chats}`}
            danger
            onConfirm={() => void run()}
            onCancel={() => setIds([])}
        />
    )
    return { ask, view }
}
