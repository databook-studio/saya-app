import { useCallback, useState } from 'react'

export interface SessionHistory {
    canBack: boolean
    canForward: boolean
    /** The title of the chat each arrow goes to; absent when it has nowhere to go. */
    backTitle: string | undefined
    forwardTitle: string | undefined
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
    exists: (sessionId: string) => boolean,
    titleOf: (sessionId: string) => string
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

    /** The next chat in that direction that is still there. */
    const toward = useCallback(
        (step: -1 | 1) => {
            let next = trail.at + step
            while (trail.ids[next] !== undefined && !exists(trail.ids[next]!)) next += step
            return next
        },
        [trail, exists]
    )

    const go = useCallback(
        (step: -1 | 1) => {
            const next = toward(step)
            const id = trail.ids[next]
            if (id === undefined) return
            setTrail({ ...trail, at: next, moving: id !== activeId })
            open(id)
        },
        [trail, activeId, toward, open]
    )

    const backId = trail.ids[toward(-1)]
    const forwardId = trail.ids[toward(1)]

    return {
        canBack: backId !== undefined,
        canForward: forwardId !== undefined,
        backTitle: backId === undefined ? undefined : titleOf(backId),
        forwardTitle: forwardId === undefined ? undefined : titleOf(forwardId),
        back: useCallback(() => go(-1), [go]),
        forward: useCallback(() => go(1), [go]),
    }
}
