import type { PromptBlock } from '../protocol/content'
import { isObj } from '../protocol/guards'

/**
 * Attached documents on the wire, all in one place: what the engine takes, the block that
 * carries one, and what it says it read. The engine reads the text; this end only carries bytes.
 */

const PDF_TYPE = 'application/pdf'
const MAX_REPORTED = 16

export interface DocumentLimits {
    maxBytes: number
    maxPages: number
    maxDocuments: number
}

/** A document the engine read, and which of its pages went to the model. */
export interface DocumentRead {
    name: string
    pages: number
    firstPage: number
    lastPage: number
}

const count = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/** `_meta.saya.documents` of `initialize`, when PDFs are among the types. */
export function parseDocumentLimits(value: unknown): DocumentLimits | undefined {
    if (!isObj(value) || !Array.isArray(value.types) || !value.types.includes(PDF_TYPE)) return
    const { maxBytes, maxPages, maxDocuments } = value
    if (!count(maxBytes) || !count(maxPages) || !count(maxDocuments)) return
    return { maxBytes, maxPages, maxDocuments }
}

export const documentBlock = (name: string, base64: string): PromptBlock => ({
    type: 'resource',
    resource: { uri: `attachment:${name}`, mimeType: PDF_TYPE, blob: base64 },
})

/** `_meta.saya.documents` of a prompt's answer. A display aid: a bad entry is dropped. */
export function parseDocumentsRead(meta: unknown): DocumentRead[] | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !Array.isArray(meta.saya.documents)) return
    const read = meta.saya.documents.slice(0, MAX_REPORTED).flatMap(entry => {
        if (!isObj(entry) || typeof entry.name !== 'string' || !count(entry.pages)) return []
        const { name, pages, firstPage, lastPage } = entry
        return [
            {
                name,
                pages,
                firstPage: count(firstPage) ? firstPage : 1,
                lastPage: count(lastPage) ? lastPage : pages,
            },
        ]
    })
    return read.length > 0 ? read : undefined
}
