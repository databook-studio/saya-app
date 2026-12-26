import { useCallback } from 'react'
import type { SayaStore } from '../state/store'
import {
    holdsText,
    hostError,
    ignoredText,
    type WorktreeHost,
    type WorktreeMap,
} from '../state/worktrees'

/** What the delete question knows about the copy a chat worked in. */
export interface Copy {
    path: string
    /** Why it stays whatever is chosen; empty when it could be removed. */
    stays: string
    /** It can be removed along with the chat. */
    offered: boolean
    /** What removing it takes that Git does not count; empty when nothing. */
    takes?: string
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
            let takes
            try {
                const open = Object.values(store.getSnapshot().sessions)
                // Its helpers are deleted with it.
                const others = (await store.chatsIn(path)).filter(
                    c => c.sessionId !== chat && c.parentSessionId !== chat
                )
                const inUse = open.filter(
                    s =>
                        s.cwd === path &&
                        s.sessionId !== chat &&
                        s.readOnly?.parentSessionId !== chat
                )
                if (others.length + inUse.length > 0) return no('Another chat uses the same copy.')
                const holds = await host.state(path)
                const held = holdsText(holds)
                if (held) return no(`It holds ${held}.`)
                takes = ignoredText(holds, 'its')
            } catch {
                return no('What it holds could not be checked.')
            }
            return { path, stays: '', offered: true, takes }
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
