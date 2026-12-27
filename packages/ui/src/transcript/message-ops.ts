import type { Again } from '../state/sent-parts'

/** What a host can do with a named message. Each is absent when the engine does not offer it. */
export interface MessageOps {
    /** Rewind to before a message of yours; `target` is the turn before it, `text` is the message. */
    rewind?: (to: { target: string; text: string; again?: Again | undefined }) => void
    /** Where rewinding to before the first turn lands; absent when the engine cannot. */
    beforeFirst?: string
    /** A new chat holding the conversation up to and including this turn. */
    fork?: (messageId: string) => void
}
