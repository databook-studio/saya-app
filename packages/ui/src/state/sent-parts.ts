import type { QueuedMessage } from '../composer/queue'
import { visible } from '../utils/visible'
import { namesInWords } from '../composer/left-out'
import type { MessageDocument } from './message-documents'
import type { TranscriptItem } from './types'

/** What went with a message beside its text, held while the app runs so it can go again. */
export type SentParts = Pick<QueuedMessage, 'images' | 'files' | 'mentions' | 'pastes'>

/** A message to send another time: what the app still has of it, and the names of the rest. */
export interface Again {
    parts?: SentParts
    missing: readonly string[]
}

export type UserItem = Extract<TranscriptItem, { kind: 'user' }>

/** Characters of attached files one chat holds for that: two of the longest messages. */
export const MAX_KEPT_PARTS = 40 * 1024 * 1024

export const hasParts = (parts: SentParts): boolean =>
    parts.images.length + parts.files.length + parts.mentions.length + parts.pastes.length > 0

const sizeOf = ({ images, files, pastes }: SentParts) =>
    images.reduce((sum, i) => sum + i.data.length + i.preview.length, 0) +
    files.reduce((sum, f) => sum + f.text.length + (f.data?.length ?? 0), 0) +
    pastes.reduce((sum, p) => sum + p.length, 0)

/** Holds the newest message's files, and older ones up to the limit; the rest are only named. */
export function trimParts(items: TranscriptItem[], limit = MAX_KEPT_PARTS): TranscriptItem[] {
    let room = limit
    let newest = true
    return [...items]
        .reverse()
        .map(item => {
            if (item.kind !== 'user' || !item.parts) return item
            room -= sizeOf(item.parts)
            const kept = newest || room >= 0
            newest = false
            if (kept) return item
            const { parts: _, ...rest } = item
            return rest
        })
        .reverse()
}

/**
 * What to send `item` again with. `lost` are the documents of a reopened chat's message. Nothing
 * when the message was only its text.
 */
export function againOf(item: UserItem, lost: readonly MessageDocument[] = []): Again | undefined {
    if (item.parts) return { parts: item.parts, missing: [] }
    // One without a size was named in the folder, not attached.
    const documents = (item.documents ?? []).filter(d => d.size !== undefined)
    const missing = [...documents, ...lost].map(d => d.name).concat(item.images ?? [])
    return missing.length > 0 ? { missing } : undefined
}

/** Said in the message box when files of the message are gone. */
export const attachAgain = (names: readonly string[]): string =>
    names.length === 1
        ? `${visible(names[0]!)} is no longer in the app. Attach it again before you send.`
        : `${namesInWords(names)} are no longer in the app. Attach them again before you send.`
