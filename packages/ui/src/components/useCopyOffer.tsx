import { useCallback } from 'react'
import type { SayaStore } from '../state/store'
import { holdsText, hostError, type WorktreeHost, type WorktreeMap } from '../state/worktrees'

/** What the delete question knows about the copy a chat worked in. */
export interface Copy {
    path: string
    /** Why it stays whatever is chosen; empty when it could be removed. */
    stays: string
    /** It can be removed along with the chat. */
    offered: boolean
}

export interface Copies {
    host: WorktreeHost | undefined
    map: WorktreeMap
    refresh: () => Promise<void>
}

/** Offers to remove a deleted chat's own copy, only when nothing in it would be lost. */
export function useCopyOffer(store: SayaStore, { host, map, refresh }: Copies) {
    const look = useCallback(
        async (chat: string, path: string): Promise<Copy | undefined> => {
            if (!map.has(path)) return undefined
            const no = (stays: string): Copy => ({ path, stays, offered: false })
            if (!host?.state || !host.removeClean) return no('')
            try {
                const open = Object.values(store.getSnapshot().sessions)
                const chats = [...(await store.chatsIn(path)), ...open.filter(s => s.cwd === path)]
                if (chats.some(c => c.sessionId !== chat))
                    return no('Another chat uses the same copy.')
                const held = holdsText(await host.state(path))
                if (held) return no(`It holds ${held}.`)
            } catch {
                return no('What it holds could not be checked.')
            }
            return { path, stays: '', offered: true }
        },
        [store, host, map]
    )
    const remove = useCallback(
        async (path: string) => {
            const left = `The chat is deleted. Its copy of the project is still in ${path}`
            try {
                if (!(await host?.removeClean?.(path))) store.showNote(left)
            } catch (error) {
                store.showNotice(`${left}: ${hostError(error)}`)
            }
            await refresh()
        },
        [store, host, refresh]
    )
    return { look, remove }
}
