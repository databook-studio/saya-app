import { describe, expect, it } from 'vitest'
import { folderKind, suggestionsFor } from './suggestions'

const file = (name: string) => ({ name, dir: false })
const dir = (name: string) => ({ name, dir: true })
const labels = (...args: Parameters<typeof suggestionsFor>) =>
    suggestionsFor(...args).map(s => s.label)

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
    it('asks for Plan mode only where the words need it', () => {
        const planned = [...suggestionsFor('code', true), ...suggestionsFor('other', false)]
            .filter(s => s.plan)
            .map(s => s.label)
        expect(planned).toEqual(['Plan a change first', 'Tidy this folder'])
    })
})
