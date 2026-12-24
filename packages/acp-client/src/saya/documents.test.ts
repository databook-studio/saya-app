import { describe, expect, it } from 'vitest'
import { parsePromptResult } from '../protocol/results'
import { parseSayaCapabilities } from './capabilities'
import { documentBlock } from './documents'

const stated = {
    types: ['application/pdf'],
    maxBytes: 10_485_760,
    maxPages: 300,
    maxDocuments: 4,
}

describe('documents on the wire', () => {
    it('reads what the engine takes, only when it takes PDFs', () => {
        expect(parseSayaCapabilities({ saya: { documents: stated } }).documents).toEqual({
            maxBytes: 10_485_760,
            maxPages: 300,
            maxDocuments: 4,
        })
        for (const bad of [
            undefined,
            { ...stated, types: ['text/rtf'] },
            { ...stated, maxBytes: 0 },
            { ...stated, maxDocuments: 'four' },
        ])
            expect(parseSayaCapabilities({ saya: { documents: bad } }).documents).toBeUndefined()
    })

    it('sends a PDF as an embedded resource', () => {
        expect(documentBlock('a report.pdf', 'JVBERi0x')).toEqual({
            type: 'resource',
            resource: {
                uri: 'attachment:a report.pdf',
                mimeType: 'application/pdf',
                blob: 'JVBERi0x',
            },
        })
    })

    it('reads which pages the answer says went to the model, and drops what makes no sense', () => {
        const read = (documents: unknown) =>
            parsePromptResult({ stopReason: 'end_turn', _meta: { saya: { documents } } }).documents
        expect(read([{ name: 'a.pdf', pages: 40, firstPage: 1, lastPage: 9 }])).toEqual([
            { name: 'a.pdf', pages: 40, firstPage: 1, lastPage: 9 },
        ])
        expect(read([{ name: 'a.pdf', pages: 3 }])).toEqual([
            { name: 'a.pdf', pages: 3, firstPage: 1, lastPage: 3 },
        ])
        expect(read([{ name: 'a.pdf', pages: -1 }, { pages: 2 }, 7])).toBeUndefined()
        expect(read(undefined)).toBeUndefined()
    })
})
