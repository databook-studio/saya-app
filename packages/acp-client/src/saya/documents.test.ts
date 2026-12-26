import { describe, expect, it } from 'vitest'
import { parsePromptResult } from '../protocol/results'
import { parseSayaCapabilities } from './capabilities'
import { documentBlock } from './documents'

const WORD = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

const stated = {
    types: ['application/pdf'],
    maxBytes: 10_485_760,
    maxPages: 300,
    maxDocuments: 4,
}

describe('documents on the wire', () => {
    it('reads what the engine takes, only when it takes a kind known here', () => {
        expect(parseSayaCapabilities({ saya: { documents: stated } }).documents).toEqual({
            types: ['application/pdf'],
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

    it('keeps the kinds known here and ignores the others', () => {
        const types = ['text/rtf', 7, WORD, 'application/pdf', WORD]
        expect(
            parseSayaCapabilities({ saya: { documents: { ...stated, types } } }).documents?.types
        ).toEqual(['application/pdf', WORD])
    })

    it('sends a document as an embedded resource', () => {
        expect(documentBlock('a report.pdf', 'application/pdf', 'JVBERi0x')).toEqual({
            type: 'resource',
            resource: {
                uri: 'attachment:a report.pdf',
                mimeType: 'application/pdf',
                blob: 'JVBERi0x',
            },
        })
    })

    const read = (documents: unknown) =>
        parsePromptResult({ stopReason: 'end_turn', _meta: { saya: { documents } } }).documents
    const whole = { name: 'a.pdf', unit: 'page', pages: 3, firstPage: 1, lastPage: 3, notes: [] }

    it('reads which pages the answer says went to the model, and drops what makes no sense', () => {
        expect(read([{ name: 'a.pdf', pages: 40, firstPage: 1, lastPage: 9 }])).toEqual([
            { ...whole, pages: 40, lastPage: 9 },
        ])
        expect(read([{ name: 'a.pdf', pages: 3 }])).toEqual([whole])
        expect(read([{ name: 'a.pdf', pages: -1 }, { pages: 2 }, 7])).toBeUndefined()
        expect(read(undefined)).toBeUndefined()
    })

    it('takes the engine’s own word for a page, and only a plain word', () => {
        const unit = (said: unknown) => read([{ name: 'a.pdf', pages: 3, unit: said }])![0]!.unit
        expect(unit('slide')).toBe('slide')
        expect(unit('part')).toBe('part')
        for (const bad of [undefined, 7, '', 'a page', '<b>', 'x'.repeat(40)])
            expect(unit(bad)).toBe('page')
    })

    it('reads what could not be read, bounded', () => {
        const notes = (said: unknown) => read([{ name: 'a.pdf', pages: 3, notes: said }])![0]!.notes
        expect(notes(['page 2: 1 letter could not be read', 7, '  '])).toEqual([
            'page 2: 1 letter could not be read',
        ])
        expect(notes('all of it')).toEqual([])
        expect(notes(Array.from({ length: 99 }, (_, i) => `page ${i}`))).toHaveLength(20)
        expect(notes(['x'.repeat(5000)])[0]!.length).toBeLessThanOrEqual(200)
    })
})
