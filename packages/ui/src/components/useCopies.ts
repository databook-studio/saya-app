import { useMemo } from 'react'
import type { CopiesApi, LeftCopy } from '../settings/CopiesGroup'
import type { SayaStore } from '../state/store'
import { holdsText, ignoredText, type WorktreeHost } from '../state/worktrees'

/** The copies no chat uses, and what may be done with each. Absent: the host cannot say. */
export function useCopies(store: SayaStore, host: WorktreeHost | undefined): CopiesApi | undefined {
    return useMemo(() => {
        const { state, removeClean, reveal } = host ?? {}
        if (!host || !state || !removeClean || !reveal) return undefined
        const left = async (): Promise<LeftCopy[]> => {
            const found: LeftCopy[] = []
            for (const info of await host.list()) {
                const open = Object.values(store.getSnapshot().sessions)
                if (open.some(s => s.cwd === info.path)) continue
                // A list of chats that cannot be read to its end rejects: nothing is offered.
                if ((await store.chatsIn(info.path)).length > 0) continue
                let takes = ''
                const stays = await state(info.path).then(
                    holds => {
                        const held = holdsText(holds)
                        takes = held ? '' : ignoredText(holds, 'it')
                        return held ? `It holds ${held}.` : ''
                    },
                    () => 'What it holds could not be checked.'
                )
                found.push({ ...info, stays, takes })
            }
            return found
        }
        return {
            list: left,
            reveal: path => void reveal(path).catch(() => undefined),
            remove: async path => void (await removeClean(path)),
        }
    }, [store, host])
}
