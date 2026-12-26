import { describe, expect, it } from 'vitest'
import { folderKind, suggestionsFor, type FolderKind } from './suggestions'

const file = (name: string) => ({ name, dir: false })
const dir = (name: string) => ({ name, dir: true })
const labels = (kind: FolderKind, git: boolean, documents = false) =>
    suggestionsFor(kind, git, documents).map(s => s.label)

describe('folderKind', () => {
    it('is code with a project file or a source file at the top', () => {
        expect(folderKind([file('Cargo.toml')])).toBe('code')
        expect(folderKind([file('package.json'), dir('docs')])).toBe('code')
        expect(folderKind([file('analysis.py')])).toBe('code')
        expect(folderKind([file('App.csproj')])).toBe('code')
    })
    it('is another folder otherwise, whatever the sub-folders are called', () => {
        expect(folderKind([file('letter.docx'), file('budget.xlsx'), dir('main.py')])).toBe('other')
        expect(folderKind([])).toBe('other')
    })
})

describe('suggestionsFor', () => {
    it('offers code work in a code project', () => {
        expect(labels('code', true)).toEqual([
            'Explain this project',
            'Find and fix a failing test',
            'Plan a change first',
            'Review my uncommitted changes',
        ])
    })
    it('offers no review of changes without git', () => {
        expect(labels('code', false)).not.toContain('Review my uncommitted changes')
    })
    it('offers everyday work elsewhere, and no folder tidying without a folder', () => {
        expect(labels('other', false)).toEqual([
            'Sum up a document',
            'Tidy this folder',
            'Draft a letter',
            'Compare two web pages',
        ])
        expect(labels('none', false)).toEqual([
            'Sum up a document',
            'Draft a letter',
            'Compare two web pages',
        ])
    })
    it('offers work with an attached document only when the engine reads them', () => {
        expect(labels('code', true, true)).toEqual([
            ...labels('code', true),
            'Check the code against a document',
        ])
        for (const kind of ['other', 'none'] as const) {
            expect(labels(kind, false, true)[0]).toBe('Sum up a document you attach')
            expect(labels(kind, false, true)).toHaveLength(labels(kind, false).length)
        }
    })
    it('asks for Plan mode only where the words need it', () => {
        const planned = [
            ...suggestionsFor('code', true, false),
            ...suggestionsFor('other', false, false),
        ]
            .filter(s => s.plan)
            .map(s => s.label)
        expect(planned).toEqual(['Plan a change first', 'Tidy this folder'])
    })
})
