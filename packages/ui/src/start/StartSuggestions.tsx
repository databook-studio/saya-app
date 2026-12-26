import { useSyncExternalStore } from 'react'
import type { ChatHost } from '../components/types'
import { DRAFT_MODES } from '../composer/draft-options'
import type { ChatActions } from '../state/chat-actions'
import type { SessionView } from '../state/types'
import { suggestionsFor } from './suggestions'
import { useFolderKind } from './useFolderKind'

type Props = {
    store: ChatActions
    session: SessionView | undefined
    host: ChatHost | undefined
    folder: string
    /** The engine reads attached documents. */
    documents: boolean
    /** Puts the words in the message box and focuses it. Nothing is sent. */
    fill: (text: string) => void
}

/** A few things to start with. Gone as soon as the message box holds anything. */
export function StartSuggestions({ store, session, host, folder, documents, fill }: Props) {
    const { book } = store.outbox
    const id = session?.sessionId ?? ''
    const draft = useSyncExternalStore(book.subscribe, () => book.get(id))
    const open = useFolderKind(host, folder)
    const held =
        draft.text ||
        draft.mentions.length ||
        draft.pastes.length ||
        draft.attachments.length ||
        draft.files.length
    if (!open || held) return null
    const modes = session ? session.modes : DRAFT_MODES
    const canPlan = modes?.availableModes.some(mode => mode.id === 'plan')
    return (
        <div className="saya-suggestions" role="group" aria-label="Suggestions">
            {suggestionsFor(open.kind, open.git, documents).map(suggestion => (
                <button
                    key={suggestion.label}
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    onClick={() => {
                        fill(suggestion.text)
                        if (!suggestion.plan || !canPlan) return
                        if (session) void store.setMode('plan')
                        else store.setDraft({ mode: 'plan' })
                    }}
                >
                    {suggestion.label}
                </button>
            ))}
        </div>
    )
}
