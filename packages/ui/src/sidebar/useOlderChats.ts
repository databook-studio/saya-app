import { useEffect, useMemo, useState, type UIEvent } from 'react'
import type { SidebarModel } from '../state/sidebar-model'
import type { SessionListState } from '../state/types'
import { newestOnly, SHOWN_STEP } from './newest'

/** What the sidebar can do about chats the engine has not sent yet. */
export interface OlderChats {
    load(): Promise<void>
    loadAll(): Promise<void>
    /** Some of the chats on pages not read yet are archived. */
    archivedElsewhere: boolean
}

/** Draws the newest chats, and more as they are asked for or scrolled to. */
export function useOlderChats(
    model: SidebarModel,
    list: SessionListState,
    query: string,
    older: OlderChats | undefined
) {
    // How many are drawn belongs to what is shown: a search starts from the top again.
    const [drawn, setDrawn] = useState({ limit: SHOWN_STEP, searching: false })
    const [reading, setReading] = useState(false)
    const items = list.status === 'ready' ? list.items : undefined
    const unread = list.status === 'ready' && list.nextCursor !== undefined
    const rank = useMemo(() => new Map(items?.map((s, i) => [s.sessionId, i])), [items])
    const searching = query.trim() !== ''
    const limit = drawn.searching === searching ? drawn.limit : SHOWN_STEP
    const trimmed = newestOnly(model, rank, limit)

    // A search looks at every chat, not only the pages read so far.
    useEffect(() => {
        if (searching && unread) void older?.loadAll()
    }, [searching, unread, older])

    const more = trimmed.hidden || unread
    const show = () => {
        if (!more || reading) return
        const next = limit + SHOWN_STEP
        setDrawn({ limit: next, searching })
        if (!unread || (items?.length ?? 0) >= next || !older) return
        setReading(true)
        void older.load().finally(() => setReading(false))
    }
    const onScroll = (event: UIEvent<HTMLElement>) => {
        const box = event.currentTarget
        if (box.scrollTop > 0 && box.scrollHeight - box.scrollTop - box.clientHeight < 80) show()
    }
    return { model: trimmed.model, more, reading, unread, show, onScroll }
}
