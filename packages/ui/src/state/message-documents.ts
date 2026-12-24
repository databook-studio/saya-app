import type { DocumentRead } from '@saya/acp-client'
import type { SessionView, TranscriptItem } from './types'

/** A PDF sent with a message, and what the engine said it read of it. */
export interface MessageDocument {
    name: string
    size: number
    pages?: number
    firstPage?: number
    lastPage?: number
}

/** Puts what the engine read onto the latest message that carried documents. */
export function stampDocuments(view: SessionView, read: readonly DocumentRead[]): SessionView {
    let at = view.items.length - 1
    while (at >= 0 && view.items[at]!.kind !== 'user') at -= 1
    const item = view.items[at] as Extract<TranscriptItem, { kind: 'user' }> | undefined
    if (!item?.documents) return view
    const left = [...read]
    const documents = item.documents.map(sent => {
        const found = left.findIndex(r => r.name === sent.name)
        if (found < 0) return sent
        const [{ pages, firstPage, lastPage }] = left.splice(found, 1) as [DocumentRead]
        return { ...sent, pages, firstPage, lastPage }
    })
    const items = view.items.map((other, i) => (i === at ? { ...item, documents } : other))
    return { ...view, items }
}
