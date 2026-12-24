import { describe, expect, it } from 'vitest'
import { buildDiff } from '../utils/diff-lines'
import { numberPatch } from './patch-lines'

describe('Windows line endings', () => {
    it('are not part of a line in a git diff', () => {
        const lines = numberPatch('@@ -1 +1 @@\r\n-old\r\n+new\r\n')
        expect(lines.map(l => l.text)).toEqual(['@@ -1 +1 @@', '-old', '+new'])
    })

    it('do not make an unchanged line count as changed in an edit preview', () => {
        const diff = buildDiff('a\r\nb\r\n', 'a\nc\n')
        expect(diff).toMatchObject({ status: 'ok', added: 1, removed: 1 })
        expect(diff.status === 'ok' && diff.rows[0]).toMatchObject({ kind: 'ctx', text: 'a' })
    })
})
