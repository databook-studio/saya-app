import { describe, expect, it } from 'vitest'
import { commentText, numberPatch } from './patch-lines'

const PATCH = [
    'diff --git a/a.md b/a.md',
    'index 111..222 100644',
    '--- a/a.md',
    '+++ b/a.md',
    '@@ -10,4 +10,5 @@ heading',
    ' keep',
    '-old',
    '+new',
    '+extra',
    ' tail',
    '@@ -40 +41,2 @@',
    ' same',
    '+added',
].join('\n')

describe('numberPatch', () => {
    const lines = numberPatch(PATCH)

    it('numbers context and added lines by the new file and removed lines by the old', () => {
        const at = (text: string) => lines.find(l => l.text === text)!
        expect(at(' keep')).toMatchObject({ kind: 'ctx', oldNo: 10, newNo: 10 })
        expect(at('-old')).toMatchObject({ kind: 'del', oldNo: 11, newNo: undefined })
        expect(at('+new')).toMatchObject({ kind: 'add', oldNo: undefined, newNo: 11 })
        expect(at('+extra')).toMatchObject({ kind: 'add', newNo: 12 })
        expect(at(' tail')).toMatchObject({ kind: 'ctx', oldNo: 12, newNo: 13 })
    })

    it('restarts at each hunk header, with the count omitted meaning one line', () => {
        expect(lines.find(l => l.text === ' same')).toMatchObject({ oldNo: 40, newNo: 41 })
        expect(lines.find(l => l.text === '+added')).toMatchObject({ newNo: 42 })
    })

    it('does not number headers, hunk lines or the file markers', () => {
        for (const text of [
            'diff --git a/a.md b/a.md',
            '--- a/a.md',
            '+++ b/a.md',
            '@@ -40 +41,2 @@',
        ]) {
            const line = lines.find(l => l.text === text)!
            expect(line.oldNo).toBeUndefined()
            expect(line.newNo).toBeUndefined()
        }
        expect(lines.find(l => l.text.startsWith('@@'))!.kind).toBe('hunk')
    })

    it('keeps "\\ No newline" notes unnumbered and a line that starts with --- inside a hunk numbered', () => {
        const odd = numberPatch('@@ -1,2 +1,2 @@\n---dashes\n+++plus\n\\ No newline at end of file')
        expect(odd[1]).toMatchObject({ kind: 'del', oldNo: 1 })
        expect(odd[2]).toMatchObject({ kind: 'add', newNo: 1 })
        expect(odd[3]!.oldNo).toBeUndefined()
    })
})

describe('commentText', () => {
    it('quotes the path, the line and the line itself, then the comment', () => {
        expect(
            commentText(
                'src/a.md',
                { kind: 'add', text: '+new', newNo: 11, oldNo: undefined },
                ' Fix this '
            )
        ).toBe('> `src/a.md:11` +new\nFix this')
    })

    it('says a removed line is removed, by its old number', () => {
        expect(
            commentText('a.md', { kind: 'del', text: '-old', oldNo: 11, newNo: undefined }, 'why?')
        ).toBe('> `a.md:11 (removed)` -old\nwhy?')
    })

    it('keeps a long quoted line short', () => {
        const text = commentText(
            'a.md',
            { kind: 'add', text: `+${'x'.repeat(500)}`, newNo: 1, oldNo: undefined },
            'c'
        )
        expect(text.split('\n')[0]!.length).toBeLessThan(220)
        expect(text.split('\n')[0]).toContain('…')
    })

    it('never lets the quoted line start a second quote line', () => {
        const text = commentText(
            'a.md',
            { kind: 'add', text: '+a\nb', newNo: 1, oldNo: undefined },
            'c'
        )
        expect(text.split('\n')).toHaveLength(2)
    })
})
