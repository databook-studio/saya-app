import { describe, expect, it } from 'vitest'
import { buildDiff, MAX_DIFF_CHARS } from './diff-lines'

describe('buildDiff', () => {
    it('marks added and removed lines with line numbers and counts', () => {
        const result = buildDiff('a\nb\nc\n', 'a\nB\nc\nd\n')
        if (result.status !== 'ok') throw new Error('expected a diff')
        expect(result.added).toBe(2)
        expect(result.removed).toBe(1)
        const rows = result.rows.flatMap(r => (r.kind === 'gap' ? [] : [`${r.kind}:${r.text}`]))
        expect(rows).toEqual(['ctx:a', 'del:b', 'add:B', 'ctx:c', 'add:d'])
    })

    it('treats a new file as all additions', () => {
        const result = buildDiff(null, 'x\ny\n')
        expect(result).toMatchObject({ status: 'ok', added: 2, removed: 0 })
    })

    it('collapses long unchanged runs, keeping three lines of context', () => {
        const lines = Array.from({ length: 40 }, (_, i) => `l${i}`)
        const result = buildDiff(
            lines.join('\n'),
            [...lines.slice(0, 20), 'changed', ...lines.slice(21)].join('\n')
        )
        if (result.status !== 'ok') throw new Error('expected a diff')
        const gaps = result.rows.filter(r => r.kind === 'gap')
        expect(gaps).toHaveLength(2)
        expect(result.rows.filter(r => r.kind === 'ctx')).toHaveLength(6)
    })

    it('reports no rows when nothing changed', () => {
        expect(buildDiff('same\n', 'same\n')).toMatchObject({
            status: 'ok',
            rows: [],
            added: 0,
            removed: 0,
        })
    })

    it('refuses to diff beyond the bound', () => {
        expect(buildDiff('x'.repeat(MAX_DIFF_CHARS), 'y')).toEqual({ status: 'too_large' })
    })
})
