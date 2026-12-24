import { DraftBook } from '../state/draft-book'
import type { Attachment } from './attachments'
import { base64Length, fitImage, fromBase64, shares, type Codec } from './image-fit'

const picked = (item: Attachment) => item.preview.slice(item.preview.indexOf(',') + 1)

export const sentLength = (items: readonly Attachment[]) =>
    items.reduce((sum, item) => sum + item.data.length, 0)

interface Fit {
    items: Attachment[]
    refused: { id: string; error: string }[]
}

/**
 * Makes images share `room` base64 characters, each from its original, never from an earlier
 * smaller copy. One that cannot fit is left as it was and reported.
 */
export async function fitAll(
    items: readonly Attachment[],
    room: number,
    codec: Codec | undefined
): Promise<Fit> {
    const originals = items.map(item => fromBase64(picked(item)))
    const budgets = shares(
        originals.map(bytes => base64Length(bytes.length)),
        room
    )
    const out: Fit = { items: [], refused: [] }
    for (const [i, item] of items.entries()) {
        const declared = /^data:([^;,]*)/.exec(item.preview)?.[1]
        const result = await fitImage(
            item.name,
            originals[i]!,
            budgets[i]!,
            codec,
            undefined,
            declared
        )
        if ('error' in result) out.refused.push({ id: item.id, error: result.error })
        out.items.push('ok' in result ? { ...item, ...result.ok } : item)
    }
    return out
}

const chains = new WeakMap<DraftBook, Map<string, Promise<void>>>()

/** Runs image work for one box in turn, and marks the box as not ready until it is done. */
export function inTurn(book: DraftBook, key: string, work: () => Promise<void>): Promise<void> {
    let boxes = chains.get(book)
    if (!boxes) chains.set(book, (boxes = new Map()))
    book.update(key, d => ({ ...d, preparing: d.preparing + 1 }))
    const next = (boxes.get(key) ?? Promise.resolve())
        .then(work)
        .catch(() => undefined)
        .finally(() => book.update(key, d => ({ ...d, preparing: d.preparing - 1 })))
    boxes.set(key, next)
    return next
}

/** Puts the smaller copies where those images still are; the box may have changed meanwhile. */
export function applyFit(book: DraftBook, key: string, fitted: readonly Attachment[]) {
    book.update(key, d => ({
        ...d,
        attachments: d.attachments.map(a => fitted.find(f => f.id === a.id) ?? a),
    }))
}
