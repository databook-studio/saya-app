import { useCallback, useState, type Dispatch } from 'react'
import type { LayoutAction, PaneId } from '../frame'
import type { ChangeRequest } from '../panel/ChangesPane'

/** Text for the composer of the chat in view; `seq` tells a new request from an old one. */
export interface Insertion {
    text: string
    seq: number
}

/**
 * The two things the transcript and the Changes pane ask of each other: show this file in the
 * Changes pane, and put this comment in the composer. Both are for the chat in view.
 */
export function useReview(pane: PaneId | null, dispatch: Dispatch<LayoutAction>) {
    const [changeRequest, setChangeRequest] = useState<ChangeRequest>()
    const [insertion, setInsertion] = useState<Insertion>()
    const showChange = useCallback(
        (path: string) => {
            setChangeRequest(last => ({ path, seq: (last?.seq ?? 0) + 1 }))
            dispatch({ type: 'show_pane', pane: 'changes' })
        },
        [dispatch]
    )
    const addComment = useCallback(
        (text: string) => setInsertion(last => ({ text, seq: (last?.seq ?? 0) + 1 })),
        []
    )
    // A request is only for the pane that was just opened; coming back later shows the list.
    if (pane !== 'changes' && changeRequest) setChangeRequest(undefined)
    return { changeRequest, showChange, insertion, addComment }
}
