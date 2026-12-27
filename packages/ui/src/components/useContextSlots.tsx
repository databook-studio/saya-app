import { useCallback, useState, type Dispatch } from 'react'
import type { ContextSlot } from '../composer/ComposerFooter'
import type { LayoutAction, PaneId } from '../frame'
import { ContextControl } from '../popover'
import type { ChatActions } from '../state/chat-actions'
import type { SessionView } from '../state/types'
import { hostFor } from './plain-folder'
import type { ChatHost } from './types'

interface FileRequest {
    path: string
    seq: number
}

/**
 * Each chat's environment and context popover, plus the one thing it can ask of the shell:
 * showing an instruction file of the chat in view in the Files pane.
 */
export function useContextSlots(
    host: ChatHost,
    pane: PaneId | null,
    dispatch: Dispatch<LayoutAction>
) {
    const [request, setRequest] = useState<FileRequest>()
    const canOpen = host.files !== undefined
    const openFile = useCallback(
        (path: string) => {
            setRequest(last => ({ path, seq: (last?.seq ?? 0) + 1 }))
            dispatch({ type: 'show_pane', pane: 'files' })
        },
        [dispatch]
    )
    // A request is only for the pane that was just opened; coming back later shows the tree.
    if (pane !== 'files' && request) setRequest(undefined)
    /** `inView`: the chat is the one the side panel follows, so its files can open there. */
    const slot = useCallback(
        (
            view: SessionView | undefined,
            actions: ChatActions,
            folder: string,
            inView: boolean
        ): ContextSlot =>
            trigger => (
                <ContextControl
                    session={view}
                    folder={folder}
                    // The chat in this column may differ from the one in view.
                    host={hostFor(host, folder)}
                    refresh={() => actions.refreshDetails()}
                    onOpenFile={inView && canOpen ? openFile : undefined}
                >
                    {trigger}
                </ContextControl>
            ),
        [host, canOpen, openFile]
    )
    return { slot, fileRequest: request, showFile: canOpen ? openFile : undefined }
}
