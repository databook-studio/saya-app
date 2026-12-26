import { useCallback, useState } from 'react'
import type { ChatActions } from '../state/chat-actions'
import { NEW_CHAT } from '../state/draft-book'
import type { Again } from '../state/sent-parts'

/** Text for the message box; each request has its own number. */
export interface Fill {
    text: string
    seq: number
    unlessTyped?: boolean
}

/** Puts a message back into the box ("Edit and resend"), or sends it once more, with its files. */
export function useRefill(sender: ChatActions, sessionId: string | undefined) {
    const [fill, setFill] = useState<Fill>()
    const key = sessionId ?? NEW_CHAT
    const onFill = useCallback(
        (text: string, unlessTyped?: boolean) =>
            setFill(last => ({
                text,
                seq: (last?.seq ?? 0) + 1,
                ...(unlessTyped ? { unlessTyped } : {}),
            })),
        []
    )
    const onEdit = useCallback(
        (text: string, again?: Again) => {
            sender.outbox.bringBack(key, text, again ?? { missing: [] })
            onFill(text)
        },
        [sender, key, onFill]
    )
    const onRetry = useCallback(
        (text: string, again?: Again) => {
            // Without its files it would be another question: the person attaches them first.
            if (again?.missing.length) onEdit(text, again)
            else if (again?.parts) sender.outbox.resend(key, text, again.parts)
            else void sender.send(text)
        },
        [sender, key, onEdit]
    )
    return { fill, onFill, onEdit, onRetry }
}
