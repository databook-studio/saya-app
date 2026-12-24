import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import type { SessionView } from '../state/types'
import { ContextPopover } from './ContextPopover'
import type { FactsHost } from './useHostFacts'

type Props = {
    /** The chat this control belongs to; absent before its first message. */
    session: SessionView | undefined
    folder: string
    host: FactsHost
    /** Reads the chat's details again (the engine's `_saya/sessionDetails`). */
    refresh: () => Promise<void>
    /** Opens a file of the folder in the Files pane. Absent: files are listed, not opened. */
    onOpenFile?: ((path: string) => void) | undefined
    /** The button that anchors it. */
    children: ReactNode
}

/** The environment and context popover for one chat: it reads the details each time it opens. */
export function ContextControl({ session, folder, host, refresh, onOpenFile, children }: Props) {
    const [open, setOpen] = useState(false)
    const reload = useEffectEvent(() => void refresh())
    useEffect(() => {
        if (open) reload()
    }, [open, session?.sessionId])
    return (
        <ContextPopover
            open={open}
            onOpenChange={setOpen}
            folder={folder}
            usage={session?.usage}
            host={host}
            details={session?.details}
            onOpenFile={
                onOpenFile &&
                (path => {
                    setOpen(false)
                    onOpenFile(path)
                })
            }
        >
            {children}
        </ContextPopover>
    )
}
