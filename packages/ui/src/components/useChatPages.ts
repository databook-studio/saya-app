import { useEffect, useMemo } from 'react'
import type { FileHost } from '../pages/FileActions'
import type { ChatPages } from '../settings'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'
import { baseName, isChatFolder } from '../utils/format'

/**
 * What the per-chat settings pages do to the chat in view. Each call goes to the engine and the
 * chat's details are read again after a change, so the page shows what the engine now says. A
 * page the engine does not offer has no member, and so no tab.
 */
export function useChatPages(
    store: SayaStore,
    state: StoreState,
    session: SessionView | undefined,
    open: boolean,
    files: FileHost
): ChatPages {
    const id =
        session && !session.readOnly && !state.children[session.sessionId]
            ? session.sessionId
            : undefined
    const { mcp, grants, memory, instructions } = state.features
    // The pages open on what the engine says now, not on what it said after the last turn.
    useEffect(() => {
        if (open && id && (mcp || memory)) void store.refreshDetails(id)
    }, [store, open, id, mcp, memory])
    const details = id ? state.sessions[id]?.details : undefined
    const cwd = session?.cwd ?? ''
    const own = isChatFolder(cwd)
    const folder = own ? 'this chat' : baseName(cwd)
    return useMemo<ChatPages>(() => {
        const { saya } = store.client
        const pages: ChatPages = { sessionId: id, folder, noFolder: own, cwd, files, details }
        if (instructions)
            pages.instructions = {
                key: saya,
                get: () => saya.instructionsGet(),
                set: (text, digest) => saya.instructionsSet(text, digest),
            }
        pages.requestsTitles = store.client.requestsTitles
        if (!id) return pages
        if (mcp)
            pages.mcp = {
                setEnabled: async (name, enabled) => {
                    await saya.mcpSetEnabled(id, name, enabled)
                    await store.refreshDetails(id)
                },
            }
        if (grants)
            pages.grants = {
                list: () => saya.grantsList(id),
                remove: grantId => saya.grantsRemove(id, grantId),
            }
        if (memory) {
            pages.memory = {
                forget: async itemId => {
                    await saya.memoryForget(id, itemId)
                    await store.refreshDetails(id)
                },
            }
            if (store.client.capabilities?.saya.memory?.add)
                pages.memory.add = async (text, everywhere) => {
                    // Its folder is the app's own: there is no project to remember it for.
                    if (own && !everywhere)
                        throw new Error('A chat without a folder has no project to remember for.')
                    const { added } = await saya.memoryAdd(id, text, everywhere)
                    await store.refreshDetails(id)
                    return added
                }
        }
        return pages
    }, [store, id, own, folder, cwd, files, details, mcp, grants, memory, instructions])
}
