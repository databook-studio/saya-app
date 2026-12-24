import type { QueuedMessage } from '../composer/queue'
import { MAX_PASTES } from '../composer/pastes'
import { MAX_IMAGES } from './limits'
import type { Draft } from './draft-book'

/** A message put back into its box, ahead of what was typed there since. */
export function giveBack(draft: Draft, message: QueuedMessage): Draft {
    const text =
        !draft.text || draft.text === message.text
            ? message.text
            : [message.text, draft.text].filter(Boolean).join('\n')
    const kept = new Set(draft.attachments.map(a => a.id))
    return {
        ...draft,
        text,
        attachments: [...message.images.filter(i => !kept.has(i.id)), ...draft.attachments].slice(
            0,
            MAX_IMAGES
        ),
        files: [
            ...message.files.filter(f => !draft.files.some(kept => kept.id === f.id)),
            ...draft.files,
        ],
        mentions: [...new Set([...draft.mentions, ...message.mentions])],
        pastes: [...message.pastes, ...draft.pastes].slice(0, MAX_PASTES),
    }
}

/** The box after its content was taken as one message. */
export const taken = (draft: Draft): Draft => ({
    ...draft,
    text: '',
    attachments: [],
    files: [],
    mentions: [],
    pastes: [],
    refusal: undefined,
})
