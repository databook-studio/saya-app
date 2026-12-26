import type { PromptBlock } from '../protocol/content'
import { isObj } from '../protocol/guards'

/**
 * Attached documents on the wire, all in one place: what the engine takes, the block that
 * carries one, and what it says it read. The engine reads the text; this end only carries bytes.
 */

const OPEN_XML = 'application/vnd.openxmlformats-officedocument.'

/**
 * The documents an engine may offer to read: the type on the wire, how such a file's name ends
 * and what a person calls it. A type that is not here is never offered.
 */
export const DOCUMENT_FORMS = [
    { type: 'application/pdf', ending: 'pdf', kind: 'PDF' },
    { type: `${OPEN_XML}wordprocessingml.document`, ending: 'docx', kind: 'Word' },
    { type: 'application/vnd.ms-word.document.macroEnabled.12', ending: 'docm', kind: 'Word' },
    { type: `${OPEN_XML}wordprocessingml.template`, ending: 'dotx', kind: 'Word' },
    { type: `${OPEN_XML}spreadsheetml.sheet`, ending: 'xlsx', kind: 'Excel' },
    { type: 'application/vnd.ms-excel.sheet.macroEnabled.12', ending: 'xlsm', kind: 'Excel' },
    { type: `${OPEN_XML}spreadsheetml.template`, ending: 'xltx', kind: 'Excel' },
    { type: `${OPEN_XML}presentationml.presentation`, ending: 'pptx', kind: 'PowerPoint' },
    {
        type: 'application/vnd.ms-powerpoint.presentation.macroEnabled.12',
        ending: 'pptm',
        kind: 'PowerPoint',
    },
    { type: `${OPEN_XML}presentationml.slideshow`, ending: 'ppsx', kind: 'PowerPoint' },
    { type: `${OPEN_XML}presentationml.template`, ending: 'potx', kind: 'PowerPoint' },
] as const

const MAX_REPORTED = 16
const MAX_NOTES = 20
const MAX_NOTE = 200

export interface DocumentLimits {
    /** The types the engine reads, of those in `DOCUMENT_FORMS`. */
    types: readonly string[]
    maxBytes: number
    maxPages: number
    maxDocuments: number
}

/** A document the engine read, which of its pages went to the model, and what it missed. */
export interface DocumentRead {
    name: string
    /** The engine's word for one of its pages: a page, a slide, a part. */
    unit: string
    pages: number
    firstPage: number
    lastPage: number
    /** Sentences on what could not be read, for a person. Untrusted text. */
    notes: string[]
}

const count = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value > 0

/** `_meta.saya.documents` of `initialize`, when a type known here is among those it takes. */
export function parseDocumentLimits(value: unknown): DocumentLimits | undefined {
    if (!isObj(value) || !Array.isArray(value.types)) return
    const stated: unknown[] = value.types
    const types = DOCUMENT_FORMS.map(form => form.type).filter(type => stated.includes(type))
    const { maxBytes, maxPages, maxDocuments } = value
    if (types.length === 0 || !count(maxBytes) || !count(maxPages) || !count(maxDocuments)) return
    return { types, maxBytes, maxPages, maxDocuments }
}

export const documentBlock = (name: string, type: string, base64: string): PromptBlock => ({
    type: 'resource',
    resource: { uri: `attachment:${name}`, mimeType: type, blob: base64 },
})

const sentences = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [])
        .flatMap(note => (typeof note === 'string' && note.trim() ? [note.trim()] : []))
        .slice(0, MAX_NOTES)
        .map(note => (note.length > MAX_NOTE ? `${note.slice(0, MAX_NOTE - 1)}…` : note))

/**
 * What the engine says of the documents it read, from its answer or from where it was kept.
 * A display aid: a bad entry is dropped.
 */
export function documentsRead(value: unknown): DocumentRead[] | undefined {
    if (!Array.isArray(value)) return
    const read = value.slice(0, MAX_REPORTED).flatMap(entry => {
        if (!isObj(entry) || typeof entry.name !== 'string' || !count(entry.pages)) return []
        const { name, unit, pages, firstPage, lastPage, notes } = entry
        return [
            {
                name,
                unit: typeof unit === 'string' && /^[a-z]{1,20}$/.test(unit) ? unit : 'page',
                pages,
                firstPage: count(firstPage) ? firstPage : 1,
                lastPage: count(lastPage) ? lastPage : pages,
                notes: sentences(notes),
            },
        ]
    })
    return read.length > 0 ? read : undefined
}

/** `_meta.saya.documents` of a prompt's answer. */
export const parseDocumentsRead = (meta: unknown): DocumentRead[] | undefined =>
    isObj(meta) && isObj(meta.saya) ? documentsRead(meta.saya.documents) : undefined
