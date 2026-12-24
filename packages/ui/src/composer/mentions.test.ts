import { describe, expect, it } from 'vitest'
import { activeMention, dropMention, fileUri, mentionBlock } from './mentions'

describe('activeMention', () => {
    it('finds the @word being typed before the caret', () => {
        expect(activeMention('look at @src/ma', 15)).toEqual({ start: 8, query: 'src/ma' })
        expect(activeMention('@', 1)).toEqual({ start: 0, query: '' })
        expect(activeMention('fix @a.ts and more', 9)).toEqual({ start: 4, query: 'a.ts' })
    })

    it('ignores an @ inside a word, after whitespace-free text, or already left behind', () => {
        expect(activeMention('mail me@example', 15)).toBeUndefined()
        expect(activeMention('@a.ts done', 10)).toBeUndefined()
        expect(activeMention('no mention', 10)).toBeUndefined()
    })
})

describe('dropMention', () => {
    it('removes the typed @word and puts the caret where it was', () => {
        const mention = activeMention('see @sr and more', 7)!
        expect(dropMention('see @sr and more', mention, 7)).toEqual({
            text: 'see and more',
            caret: 4,
        })
        expect(dropMention('@sr', { start: 0, query: 'sr' }, 3)).toEqual({ text: '', caret: 0 })
    })
})

describe('fileUri', () => {
    it('joins the folder and the relative path into a file URI, escaping each segment', () => {
        expect(fileUri('/work/notes', 'docs/a b#.md')).toBe('file:///work/notes/docs/a%20b%23.md')
        expect(fileUri('/work/notes/', './x.ts')).toBe('file:///work/notes/x.ts')
    })

    // The engine reads what follows `file://` as a path, and Windows does not count `/C:/x` as
    // absolute, nor lose a share's two leading slashes.
    it('writes Windows paths the way the engine can read them', () => {
        expect(fileUri('C:\\work\\notes', 'x.ts')).toBe('file://C:/work/notes/x.ts')
        expect(fileUri('\\\\server\\share\\a b', 'x.ts')).toBe('file:////server/share/a%20b/x.ts')
    })

    it('refuses a path that leaves the folder', () => {
        expect(fileUri('/w', '../secret')).toBeUndefined()
        expect(fileUri('/w', '/etc/passwd')).toBeUndefined()
        expect(fileUri('/w', 'a/../../b')).toBeUndefined()
    })
})

describe('mentionBlock', () => {
    it('is a resource_link named after the file', () => {
        expect(mentionBlock('/w', 'src/app.ts')).toEqual({
            type: 'resource_link',
            uri: 'file:///w/src/app.ts',
            name: 'app.ts',
        })
        expect(mentionBlock('/w', '../x')).toBeUndefined()
    })
})
