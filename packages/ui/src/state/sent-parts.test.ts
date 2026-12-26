import { describe, expect, it } from 'vitest'
import { documentRefusalText, mayWorkAgain } from './document-refusal'
import { againOf, trimParts, type UserItem } from './sent-parts'

const message = (id: string, characters: number): UserItem => ({
    kind: 'user',
    id,
    text: id,
    origin: 'local',
    documents: [{ name: `${id}.pdf`, size: characters }, { name: 'named-in-the-folder.pdf' }],
    parts: {
        images: [],
        mentions: [],
        pastes: [],
        files: [
            {
                id,
                name: `${id}.pdf`,
                size: characters,
                text: '',
                cut: false,
                data: 'x'.repeat(characters),
            },
        ],
    },
})

describe('the files of sent messages', () => {
    it('are held for the newest messages, and always for the last', () => {
        const kept = trimParts([message('a', 60), message('b', 60), message('c', 30)], 100)
        expect(kept.map(item => 'parts' in item)).toEqual([false, true, true])
        expect(trimParts([message('big', 500)], 100)[0]).toHaveProperty('parts')
    })

    it('are named once they are gone, without those that were only named in the folder', () => {
        const [old] = trimParts([message('a', 60), message('b', 90)], 100)
        expect(againOf(old as UserItem)).toEqual({ missing: ['a.pdf'] })
        expect(againOf({ kind: 'user', id: 'x', text: 'x', origin: 'local' })).toBeUndefined()
    })
})

describe('documentRefusalText', () => {
    it.each([
        ['this document is password protected', 'without the password'],
        ['this document is locked in a way that cannot be opened', 'not locked'],
        ['this document is larger than 10 MiB', 'a smaller part'],
        ['this document has more than 300 pages', 'a smaller part'],
        ['this document holds pictures, not text', 'holds text'],
        ['this document could not be read', 'save a new copy'],
        ['something new', 'Remove it to send the rest.'],
    ])('adds what to do to "%s"', (why, advice) => {
        const said = documentRefusalText(`a.pdf: ${why}`, ['b.pdf', 'a.pdf'])
        expect(said.startsWith(`a.pdf: ${why}. `)).toBe(true)
        expect(said).toContain(advice)
        expect(mayWorkAgain(why)).toBe(false)
    })

    it('leaves a sentence about something else as it is', () => {
        expect(documentRefusalText('too many blocks', ['a.pdf'])).toBe('too many blocks')
        expect(mayWorkAgain('a.pdf: this document took too long to read')).toBe(true)
    })
})
