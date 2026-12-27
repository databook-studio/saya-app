import { useEffect, useRef } from 'react'
import type { SayaStore } from '../state/store'
import type { ShellMemory, ShellMemoryStore } from '../state/memory-store'
import type { StoreState } from '../state/types'
import { isChatFolder } from '../utils/format'

/**
 * Remembers what is in view and, once on launch, brings the last chat back: the chat itself
 * when the engine still lists it, else an empty chat in the folder used last. It never
 * overrides something the user already did.
 */
export function useRestore(args: {
    store: SayaStore
    state: StoreState
    memory: ShellMemoryStore
    remembered: ShellMemory
    loaded: boolean
    /** The user's setting: false leaves the launch on an empty start. */
    enabled?: boolean
    /** The shell keeps folders for chats without one: they must be known from the person's. */
    folders?: boolean
}): void {
    const { store, state, memory, remembered, loaded, enabled = true, folders } = args
    const restored = useRef(false)
    const looked = useRef(false)
    const ready = state.engine.state === 'ready' && state.list.status !== 'loading'
    const { activeId, workspace } = state
    const items = state.list.status === 'ready' ? state.list.items : []

    useEffect(() => {
        if (restored.current || !loaded || !ready || state.list.status === 'idle') return
        if (folders && state.chatsRoot === undefined) return
        const last = remembered.lastSessionId
        const unread = state.list.status === 'ready' && state.list.nextCursor !== undefined
        // The last chat may be an old one: read further back before settling for a new one.
        if (enabled && !activeId && !workspace && last && unread && !looked.current) {
            if (!items.some(s => s.sessionId === last)) {
                looked.current = true
                void store.loadEveryChat()
                return
            }
        }
        if (looked.current && unread && !items.some(s => s.sessionId === last)) return
        restored.current = true
        if (!enabled || activeId || workspace) return
        if (last && items.some(s => s.sessionId === last)) void store.openSession(last)
        else if (remembered.recent[0]) store.newChatIn(remembered.recent[0])
    })

    const cwd = activeId ? state.sessions[activeId]?.cwd : undefined
    useEffect(() => {
        if (!activeId) return
        memory.setLast(activeId)
        if (cwd && !isChatFolder(cwd)) memory.visit(cwd)
    }, [memory, activeId, cwd])
}
