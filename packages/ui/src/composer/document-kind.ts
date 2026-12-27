import { DOCUMENT_FORMS, type DocumentLimits } from '@saya/acp-client'

/**
 * Which kind of document a file is, by its type, its name or its first bytes, and only of the
 * kinds the engine reads. The page looks no further into it: the engine reads what is inside.
 */

/** What a person calls the document a file is, by its name. */
export const documentKind = (path: string): string | undefined =>
    DOCUMENT_FORMS.find(form => form.ending === endingOf(path))?.kind

/** Where a file of each kind keeps its text, by the names of the parts its packing starts with. */
const PARTS = [
    { folder: 'word/', ending: 'docx' },
    { folder: 'xl/', ending: 'xlsx' },
    { folder: 'ppt/', ending: 'pptx' },
] as const

/** Older forms no engine reads, and the one to save them as. */
const OLDER: Record<string, string> = { doc: 'docx', xls: 'xlsx', xlsb: 'xlsx', ppt: 'pptx' }

const endingOf = (name: string) => /\.([^./\\]+)$/.exec(name)?.[1]?.toLowerCase()

const typeOf = (ending: string | undefined) =>
    DOCUMENT_FORMS.find(form => form.ending === ending)?.type

/** The ending such a file would have, from its first bytes. */
function endingInside(head: Uint8Array): string | undefined {
    const text = new TextDecoder('latin1').decode(head)
    if (text.startsWith('%PDF-')) return 'pdf'
    if (!text.startsWith('PK\x03\x04')) return undefined
    // Each packed part starts with this mark, and its name 30 bytes on.
    for (let at = 0; at >= 0; at = text.indexOf('PK\x03\x04', at + 4)) {
        const part = PARTS.find(({ folder }) => text.startsWith(folder, at + 30))
        if (part) return part.ending
    }
    return undefined
}

/** The type to send a file as, or undefined when it is not a document the engine reads. */
export function documentType(
    file: { name: string; type?: string },
    head: Uint8Array,
    limits: DocumentLimits
): string | undefined {
    // A browser writes a file's type in small letters.
    const stated = DOCUMENT_FORMS.find(form => form.type.toLowerCase() === file.type)?.type
    return [stated, typeOf(endingOf(file.name)), typeOf(endingInside(head))].find(
        type => type !== undefined && limits.types.includes(type)
    )
}

/** What to do with an older Office file, when the engine reads the newer kind. */
export function olderFormHint(name: string, limits: DocumentLimits | undefined) {
    const ending = endingOf(name)
    const newer = ending && Object.hasOwn(OLDER, ending) ? OLDER[ending] : undefined
    const type = typeOf(newer)
    if (!type || !limits?.types.includes(type)) return undefined
    return `${name} is in an Office format that cannot be read: save it as .${newer} and attach that.`
}

/** How the names of the files the engine reads end. */
export const documentEndings = (limits: DocumentLimits): string[] =>
    DOCUMENT_FORMS.filter(form => limits.types.includes(form.type)).map(form => form.ending)

/** For a file dialog that offers only those. */
export const acceptDocuments = (limits: DocumentLimits): string =>
    [...limits.types, ...documentEndings(limits).map(ending => `.${ending}`)].join(',')
