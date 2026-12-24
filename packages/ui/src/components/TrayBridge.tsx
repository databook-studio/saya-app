import * as AlertDialog from '@radix-ui/react-alert-dialog'
import { useEffect, useRef, useState } from 'react'
import type { TrayAction, TrayHost, TrayState } from './types'

/** Something waiting on the person beats a running chat, which beats nothing. */
export function trayStateOf(running: number, needsYou: number): TrayState {
    return needsYou > 0 ? 'needs_you' : running > 0 ? 'running' : 'idle'
}

type Props = {
    tray: TrayHost | undefined
    /** The user's setting: whether the icon shows at all. */
    visible: boolean
    /** The chats whose turn is running now. */
    running: readonly string[]
    /** How many chats wait on the person (approval or question). */
    needsYou: number
    onNewChat: () => void
    onStop: (sessionId: string) => void
    container: HTMLElement | null
}

/**
 * Keeps the menu-bar icon in step with the chats and answers its menu. Stopping every running
 * chat is asked about once here, in the app, before anything is cancelled.
 */
export function TrayBridge({
    tray,
    visible,
    running,
    needsYou,
    onNewChat,
    onStop,
    container,
}: Props) {
    const [asking, setAsking] = useState(false)
    const state = trayStateOf(running.length, needsYou)
    const latest = useRef({ onNewChat, runningCount: running.length })
    useEffect(() => {
        latest.current = { onNewChat, runningCount: running.length }
    })
    useEffect(() => tray?.setState(state), [tray, state])
    useEffect(() => tray?.setVisible(visible), [tray, visible])
    useEffect(
        () =>
            tray?.onAction((action: TrayAction) => {
                if (action === 'new-chat') latest.current.onNewChat()
                else if (latest.current.runningCount > 0) setAsking(true)
            }),
        [tray]
    )
    const count = running.length
    // The chats may all finish while the question is open: nothing is left to stop then.
    if (!tray || !asking || count === 0) return null
    return (
        <AlertDialog.Root open onOpenChange={open => !open && setAsking(false)}>
            <AlertDialog.Portal container={container}>
                <AlertDialog.Overlay className="saya-overlay" />
                <AlertDialog.Content className="saya-dialog">
                    <AlertDialog.Title className="saya-dialog-title">
                        Stop all running chats?
                    </AlertDialog.Title>
                    <AlertDialog.Description className="saya-dialog-desc">
                        Each reply in progress ends where it is. Chats keep what they have written
                        so far.
                    </AlertDialog.Description>
                    <div className="saya-approval-actions">
                        <AlertDialog.Cancel asChild>
                            <button type="button" className="saya-btn">
                                Cancel
                            </button>
                        </AlertDialog.Cancel>
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="primary"
                            onClick={() => {
                                setAsking(false)
                                for (const id of running) onStop(id)
                            }}
                        >
                            {count === 1 ? 'Stop 1 chat' : `Stop ${count} chats`}
                        </button>
                    </div>
                </AlertDialog.Content>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    )
}
