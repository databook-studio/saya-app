import { useSyncExternalStore } from 'react'
import type { Outbox } from '../state/outbox'
import type { SessionView } from '../state/types'

/**
 * One chat's message box: its text, mentioned files, pasted texts and queued messages, all
 * held by the outbox so they outlive this view. `NEW_CHAT` ('') is the chat not yet opened.
 */
export function useComposerFlow(outbox: Outbox, session: SessionView | undefined) {
    const { book } = outbox
    const id = session?.sessionId ?? ''
    const draft = useSyncExternalStore(book.subscribe, () => book.get(id))
    return {
        id,
        text: draft.text,
        mentions: draft.mentions,
        pastes: draft.pastes,
        queue: draft.queue,
        running: session !== undefined && session.turn.status !== 'idle',
        setDraft: (text: string) => book.update(id, d => ({ ...d, text })),
        send: () => outbox.send(id),
        edit: (messageId: string) => outbox.edit(id, messageId),
        sendNow: (messageId: string) => outbox.sendNow(id, messageId),
        removeQueued: (messageId: string) => outbox.remove(id, messageId),
        addMention: (path: string) =>
            book.update(id, d =>
                d.mentions.includes(path) ? d : { ...d, mentions: [...d.mentions, path] }
            ),
        addPaste: (text: string) => outbox.addPaste(id, text),
        removePaste: (index: number) =>
            book.update(id, d => ({ ...d, pastes: d.pastes.filter((_, i) => i !== index) })),
        removeMention: (path: string) =>
            book.update(id, d => ({ ...d, mentions: d.mentions.filter(p => p !== path) })),
    }
}
