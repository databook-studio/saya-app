import type { ReactNode } from 'react'
import { useMemo, useState } from 'react'
import type { ChatActions } from '../state/chat-actions'
import { createdAfter, rewoundNote } from '../state/created-files'
import { sessionTitle } from '../state/selectors'
import type { EngineFeatures, SessionView } from '../state/types'
import type { Again } from '../state/sent-parts'
import type { MessageOps } from '../transcript/message-ops'
import { RewindDialog } from './RewindDialog'

type Args = {
    sender: ChatActions
    session: SessionView | undefined
    features: EngineFeatures
    /** The chat's name as the sidebar shows it (a rename counts). */
    titleOf?: ((id: string | undefined) => string) | undefined
    /** Puts text in this chat's composer for editing. */
    fill: (text: string, again?: Again) => void
    /** Says that something was done. */
    onDone: (note: string) => void
}

/**
 * Rewind and fork for the messages of one chat, and the dialog that confirms a rewind. Each
 * operation exists only when the engine advertised it.
 */
export function useMessageOps({ sender, session, features, titleOf, fill, onDone }: Args): {
    ops: MessageOps | undefined
    dialog: ReactNode
} {
    const [pending, setPending] = useState<Parameters<NonNullable<MessageOps['rewind']>>[0]>()
    const scopes = features.rewind
    const canFork = features.fork === true
    const beforeFirst = features.rewindFirst
    const id = session?.sessionId
    const parent = titleOf ? titleOf(id) : sessionTitle(session)
    const ops = useMemo<MessageOps | undefined>(() => {
        if (!scopes && !canFork) return undefined
        return {
            ...(scopes ? { rewind: setPending } : {}),
            ...(beforeFirst ? { beforeFirst } : {}),
            ...(canFork
                ? { fork: (messageId: string) => void sender.fork(messageId, parent) }
                : {}),
        }
    }, [scopes, beforeFirst, canFork, sender, parent])
    // Read while the later messages are still there.
    const created = useMemo(
        () => (pending && session ? createdAfter(session, pending.target) : undefined),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [pending]
    )
    const dialog =
        pending && scopes ? (
            <RewindDialog
                key={pending.target}
                scopes={scopes}
                created={created}
                onRewind={(scope, dryRun) => sender.rewind(pending.target, scope, dryRun)}
                onDone={(scope, result) => {
                    if (scope !== 'conversation')
                        onDone(rewoundNote(result.files, created ?? new Set()))
                    // The conversation went back: the message is yours to edit and send again.
                    if (scope !== 'files') fill(pending.text, pending.again)
                    setPending(undefined)
                }}
                onClose={() => setPending(undefined)}
            />
        ) : null
    return { ops, dialog }
}
