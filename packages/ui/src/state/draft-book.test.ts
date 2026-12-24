import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
    DraftBook,
    draftBookFor,
    MAX_SAVED_BYTES,
    MAX_SAVED_DRAFTS,
    SAVE_DELAY_MS,
    type SavedDrafts,
} from './draft-book'

const store = (saved?: unknown) => ({
    load: vi.fn(() => Promise.resolve(saved)),
    save: vi.fn((_value: SavedDrafts) => Promise.resolve()),
})
const type = (book: DraftBook, key: string, text: string) => book.update(key, d => ({ ...d, text }))

describe('DraftBook: saved between launches', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())

    it('saves only the text, once after typing pauses, and reads it back', async () => {
        const host = store()
        const book = new DraftBook()
        await book.attach(host)
        type(book, 's1', 'hel')
        type(book, 's1', 'hello')
        book.update('s1', d => ({ ...d, pastes: ['secret paste'], mentions: ['a.ts'] }))
        await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
        expect(host.save.mock.calls).toEqual([[{ s1: 'hello' }]])

        const next = new DraftBook()
        await next.attach(store({ s1: 'hello', s2: 7 }))
        expect(next.get('s1').text).toBe('hello')
        expect(next.get('s2').text).toBe('')
    })

    it('forgets an emptied or dropped box', async () => {
        const host = store({ a: 'one', b: 'two' })
        const book = new DraftBook()
        await book.attach(host)
        type(book, 'a', '')
        book.drop('b')
        await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
        expect(host.save).toHaveBeenLastCalledWith({})
    })

    it('bounds how much is written', async () => {
        const host = store()
        const book = new DraftBook()
        await book.attach(host)
        type(book, 'huge', 'x'.repeat(MAX_SAVED_BYTES))
        for (let i = 0; i < MAX_SAVED_DRAFTS + 5; i++) type(book, `s${i}`, 'é'.repeat(100))
        await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS)
        const written = host.save.mock.calls.at(-1)![0]
        expect(Object.keys(written)).toHaveLength(MAX_SAVED_DRAFTS)
        expect(written['huge']).toBeUndefined()
    })

    it('keeps what was typed before the saved text arrived', async () => {
        const book = new DraftBook()
        const loading = book.attach(store({ s1: 'old', s2: 'kept' }))
        type(book, 's1', 'new')
        await loading
        expect(book.get('s1').text).toBe('new')
        expect(book.get('s2').text).toBe('kept')
    })

    it('one book per host, reading the host once', async () => {
        const owner = { drafts: store({ s1: 'a' }) }
        expect(draftBookFor(owner)).toBe(draftBookFor(owner))
        expect(owner.drafts.load).toHaveBeenCalledTimes(1)
    })
})

describe('DraftBook: chats the engine never recorded', () => {
    it('moves their text to the new chat after a restart', () => {
        const book = new DraftBook()
        type(book, 'lost', 'do not lose me')
        type(book, 'known', 'stays')
        book.markUnrecorded('lost')
        book.markUnrecorded('known')
        book.reconcile(new Set(['known']))
        expect(book.get('').text).toBe('do not lose me')
        expect(book.get('known').text).toBe('stays')
    })
})
