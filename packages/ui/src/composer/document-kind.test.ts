import { DOCUMENT_FORMS } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { documentEndings, documentType, olderFormHint } from './document-kind'

const type = (ending: string) => DOCUMENT_FORMS.find(form => form.ending === ending)!.type
const limits = (...endings: string[]) => ({
    types: endings.map(type),
    maxBytes: 1000,
    maxPages: 10,
    maxDocuments: 4,
})
const all = limits('pdf', 'docx', 'xlsx', 'pptx')
const bytes = (text: string) => Uint8Array.from(text, char => char.charCodeAt(0))
/** One packed part, as the start of such a file has them. */
const part = (name: string) => `PK\x03\x04${'\0'.repeat(26)}${name}some bytes`
const kind = (name: string, head = '', stated = '', of = all) =>
    documentType({ name, type: stated }, bytes(head), of)

describe('documentType', () => {
    it('knows each kind by its type, its ending or its first bytes', () => {
        for (const ending of ['pdf', 'docx', 'xlsx', 'pptx']) {
            expect(kind(`a.${ending.toUpperCase()}`)).toBe(type(ending))
            expect(kind('a', '', type(ending))).toBe(type(ending))
        }
        const macros = limits('docm')
        expect(kind('a', '', type('docm').toLowerCase(), macros)).toBe(type('docm'))
        expect(kind('scan', '%PDF-1.7')).toBe(type('pdf'))
        const start = part('[Content_Types].xml')
        expect(kind('letter', start + part('word/document.xml'))).toBe(type('docx'))
        expect(kind('budget', start + part('xl/workbook.xml'))).toBe(type('xlsx'))
        expect(kind('talk', start + part('ppt/presentation.xml'))).toBe(type('pptx'))
    })

    it('is nothing for another packed file, or one that only mentions such a part', () => {
        expect(kind('a.zip', part('notes/a.txt'))).toBeUndefined()
        expect(kind('a.zip', part('a.txt') + 'word/document.xml')).toBeUndefined()
        expect(kind('a.txt', 'word/document.xml')).toBeUndefined()
    })

    it('is nothing for a kind the engine does not read', () => {
        const pdfOnly = limits('pdf')
        expect(kind('a.docx', part('word/document.xml'), type('docx'), pdfOnly)).toBeUndefined()
        expect(kind('a.pdf', '', '', pdfOnly)).toBe(type('pdf'))
        expect(documentEndings(pdfOnly)).toEqual(['pdf'])
    })
})

describe('olderFormHint', () => {
    it('says what to save an older Office file as, when that can be read', () => {
        expect(olderFormHint('Letter.DOC', all)).toBe(
            'Letter.DOC is in an Office format that cannot be read: save it as .docx and attach that.'
        )
        expect(olderFormHint('a.xls', all)).toContain('.xlsx')
        expect(olderFormHint('a.ppt', all)).toContain('.pptx')
        expect(olderFormHint('a.doc', limits('pdf'))).toBeUndefined()
        expect(olderFormHint('a.doc', undefined)).toBeUndefined()
        for (const other of ['a.txt', 'doc', 'a.constructor', 'a.docx'])
            expect(olderFormHint(other, all)).toBeUndefined()
    })
})
