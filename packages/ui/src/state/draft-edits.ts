import type { QueuedMessage } from '../composer/queue'
import { MAX_PASTES } from '../composer/pastes'
import { MAX_IMAGES } from './limits'
import type { Draft } from './draft-book'
import { isDocument } from '../composer/document-attach'
import { leftOut, leftOutText } from '../composer/left-out'
import { attachAgain, type Again } from './sent-parts'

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

/** The box without what a message being sent again was given back as. */
export function takeOut(draft: Draft, message: QueuedMessage): Draft {
    const rest = `${message.text}\n`
    const has = (all: readonly { id: string }[], id: string) => all.some(one => one.id === id)
    return {
        ...draft,
        text: draft.text.startsWith(rest) ? draft.text.slice(rest.length) : draft.text,
        attachments: draft.attachments.filter(a => !has(message.images, a.id)),
        files: draft.files.filter(f => !has(message.files, f.id)),
        mentions: draft.mentions.filter(m => !message.mentions.includes(m)),
        pastes: draft.pastes.filter(p => !message.pastes.includes(p)),
    }
}

/** A sent message in the box for editing, with its files, up to `documents` of those. */
export function bringBack(draft: Draft, text: string, again: Again, documents: number): Draft {
    const parts = again.parts ?? { images: [], files: [], mentions: [], pastes: [] }
    const back = giveBack({ ...draft, text: '' }, { id: '', text, ...parts })
    const extra = back.files.filter(isDocument).slice(documents)
    const all = [...parts.images, ...draft.attachments].filter(
        (a, i, list) => list.findIndex(b => b.id === a.id) === i
    )
    const out = [
        ...extra.map(f => leftOut(f.name, `${documents} documents at most in one message.`)),
        ...all
            .slice(MAX_IMAGES)
            .map(a => leftOut(a.name, `${MAX_IMAGES} pictures at most in one message.`)),
    ]
    const said = [
        ...(again.missing.length > 0 ? [attachAgain(again.missing)] : []),
        ...(out.length > 0 ? [leftOutText(out)] : []),
    ]
    return {
        ...back,
        files: back.files.filter(f => !extra.includes(f)),
        refusal: said.join(' ') || undefined,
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
