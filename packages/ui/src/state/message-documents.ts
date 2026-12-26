import type { DocumentRead } from '@saya/acp-client'
import type { SessionView, TranscriptItem } from './types'

/** A document that went with a message, and what the engine said it read of it. */
export interface MessageDocument {
    name: string
    /** Known for one attached here; not for one named in the folder, nor in a reopened chat. */
    size?: number
    read?: DocumentRead
}

/** Pairs each name with what was read under it, the same name in turn; the rest is left over. */
export function pairRead(
    documents: readonly MessageDocument[],
    read: readonly DocumentRead[]
): { documents: MessageDocument[]; left: DocumentRead[] } {
    const left = [...read]
    const paired = documents.map(document => {
        const found = left.findIndex(r => r.name === document.name)
        return found < 0 ? document : { ...document, read: left.splice(found, 1)[0]! }
    })
    return { documents: paired, left }
}

/**
 * Puts what the engine read onto the latest message. It also reads documents the message names
 * in the folder, which were not attached here: those are added.
 */
export function stampDocuments(view: SessionView, read: readonly DocumentRead[]): SessionView {
    let at = view.items.length - 1
    while (at >= 0 && view.items[at]!.kind !== 'user') at -= 1
    const item = view.items[at] as Extract<TranscriptItem, { kind: 'user' }> | undefined
    if (!item) return view
    const { documents, left } = pairRead(item.documents ?? [], read)
    const all = [...documents, ...left.map(r => ({ name: r.name, read: r }))]
    const items = view.items.map((other, i) => (i === at ? { ...item, documents: all } : other))
    return { ...view, items }
}
