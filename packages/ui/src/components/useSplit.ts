import { useCallback, useEffect, useMemo, useState } from 'react'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'

export interface SplitOption {
    id: string
    title: string
}

export interface Split {
    open: boolean
    /** The chat in the second column, once chosen. */
    id: string | undefined
    /** The chats that can go beside the one in view. */
    options: SplitOption[]
    toggle: () => void
    close: () => void
    choose: (id: string) => void
}

/**
 * At most one split: a second chat beside the one in view. Choosing a recorded chat loads it
 * without taking the view. The second column shows its picker again if its chat becomes the
 * one in view or disappears.
 */
export function useSplit(
    store: SayaStore,
    state: StoreState,
    titleOf: (id: string) => string
): Split {
    const [open, setOpen] = useState(false)
    const [id, setId] = useState<string>()
    const { activeId, sessions, list } = state
    const shown = id !== undefined && id !== activeId && sessions[id] ? id : undefined

    const options = useMemo(() => {
        const ids = new Set(Object.keys(sessions))
        if (list.status === 'ready') for (const item of list.items) ids.add(item.sessionId)
        if (activeId) ids.delete(activeId)
        return [...ids].map(option => ({ id: option, title: titleOf(option) }))
    }, [sessions, list, activeId, titleOf])

    const close = useCallback(() => {
        setOpen(false)
        setId(undefined)
    }, [])
    const toggle = useCallback(() => (open ? close() : setOpen(true)), [open, close])
    const choose = useCallback(
        (next: string) => {
            setId(next)
            void store.openSession(next, false)
        },
        [store]
    )

    useEffect(() => {
        store.setAlsoVisible(open ? shown : undefined)
        return () => store.setAlsoVisible(undefined)
    }, [store, open, shown])

    return { open, id: open ? shown : undefined, options, toggle, close, choose }
}
