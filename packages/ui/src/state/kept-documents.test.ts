import type { DocumentRead } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { cleanDocuments } from './kept-documents'
import { ChatMetaStore } from './meta-store'

const read = (over: Partial<DocumentRead> = {}): DocumentRead => ({
    name: 'a.pdf',
    unit: 'page',
    pages: 40,
    firstPage: 1,
    lastPage: 9,
    notes: ['page 4: 12 letters could not be read'],
    ...over,
})

describe('what is kept of the documents of a message', () => {
    it('keeps names, pages and notes, and drops what makes no sense', () => {
        const kept = { message: 'm1', names: ['a.pdf'], read: [read()] }
        expect(cleanDocuments([kept, 7, { message: 'm2', names: [] }])).toEqual([kept])
        expect(cleanDocuments([{ ...kept, read: 'all' }])).toEqual([
            { message: 'm1', names: ['a.pdf'] },
        ])
        // As an earlier version of the app wrote it.
        expect(cleanDocuments([{ message: 'm1', names: ['a.pdf'] }])).toHaveLength(1)
    })

    it('keeps nothing else an entry holds, such as text', () => {
        const kept = { message: 'm1', names: ['a.pdf'], read: [{ ...read(), text: 'secret' }] }
        expect(JSON.stringify(cleanDocuments([kept]))).not.toContain('secret')
    })

    it('replaces what was kept of a message when the engine said more, once', () => {
        const store = new ChatMetaStore(undefined)
        store.setDocuments('c', 'm1', ['a.pdf'])
        store.setDocuments('c', 'm1', ['a.pdf'], [read()])
        const after = store.getSnapshot()
        expect(after['c']!.documents).toEqual([{ message: 'm1', names: ['a.pdf'], read: [read()] }])
        store.setDocuments('c', 'm1', ['a.pdf'], [read()])
        expect(store.getSnapshot()).toBe(after)
    })

    it('forgets the notes of the oldest messages first, never the names', () => {
        const store = new ChatMetaStore(undefined)
        const notes = Array.from({ length: 20 }, () => 'x'.repeat(200))
        for (let i = 0; i < 60; i++) store.setDocuments(`c${i}`, 'm', ['a.pdf'], [read({ notes })])
        const chats = store.getSnapshot()
        expect(JSON.stringify(chats).length).toBeLessThan(128 * 1024)
        expect(chats['c0']!.documents).toEqual([{ message: 'm', names: ['a.pdf'] }])
        expect(chats['c59']!.documents![0]!.read).toHaveLength(1)
    })
})
