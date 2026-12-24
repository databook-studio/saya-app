import { useCallback, useState } from 'react'

export interface SessionHistory {
    canBack: boolean
    canForward: boolean
    back: () => void
    forward: () => void
}

interface Trail {
    ids: string[]
    at: number
    /** The next change of the active chat comes from back/forward, not from the user. */
    moving: boolean
}

/**
 * Back and forward through the chats the user visited in this window. Only ids the engine
 * gave are remembered; moving through the history never changes a chat.
 */
export function useSessionHistory(
    activeId: string | undefined,
    open: (sessionId: string) => void,
    exists: (sessionId: string) => boolean
): SessionHistory {
    const [trail, setTrail] = useState<Trail>({ ids: [], at: -1, moving: false })

    // Adjusting state while rendering: record each new active chat once, unless back/forward moved.
    const [seen, setSeen] = useState(activeId)
    if (activeId !== seen) {
        setSeen(activeId)
        if (activeId) {
            if (trail.moving) setTrail({ ...trail, moving: false })
            else if (trail.ids[trail.at] !== activeId) {
                const ids = [...trail.ids.slice(0, trail.at + 1), activeId]
                setTrail({ ids, at: ids.length - 1, moving: false })
            }
        }
    }

    const go = useCallback(
        (step: -1 | 1) => {
            let next = trail.at + step
            while (trail.ids[next] !== undefined && !exists(trail.ids[next]!)) next += step
            const id = trail.ids[next]
            if (id === undefined) return
            setTrail({ ...trail, at: next, moving: id !== activeId })
            open(id)
        },
        [trail, activeId, exists, open]
    )

    return {
        canBack: trail.at > 0,
        canForward: trail.at < trail.ids.length - 1,
        back: useCallback(() => go(-1), [go]),
        forward: useCallback(() => go(1), [go]),
    }
}
