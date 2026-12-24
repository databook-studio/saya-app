import { readFileSync } from 'node:fs'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PatchView } from './PatchView'

const PATCH = [
    'diff --git a/a.md b/a.md',
    'index 3f1a..9c2b 100644',
    '--- a/a.md',
    '+++ b/a.md',
    '@@ -1,2 +1,2 @@',
    '--- a removed line that starts with dashes',
    '+new',
    ' kept',
].join('\n')

describe('PatchView: a diff as a person reads it', () => {
    it('leaves out the header lines and keeps every line of the change', () => {
        const { container } = render(<PatchView path="a.md" text={PATCH} truncated={false} />)
        const shown = container.textContent ?? ''
        for (const header of ['diff --git', 'index 3f1a', '--- a/a.md', '+++ b/a.md'])
            expect(shown).not.toContain(header)
        expect(screen.getByText('--- a removed line that starts with dashes')).toBeInTheDocument()
        expect(shown).toContain('+new')
    })

    it('still says what a change without lines is', () => {
        const mode = 'diff --git a/x b/x\nold mode 100644\nnew mode 100755\n'
        const { container } = render(<PatchView path="x" text={mode} truncated={false} />)
        expect(container.textContent).toContain('new mode 100755')
        expect(container.textContent).not.toContain('diff --git')
    })

    it('wraps long lines instead of cutting them off', () => {
        const css = readFileSync('src/theme/workspace.css', 'utf8')
        expect(css).toMatch(/\.saya-patch[^{]*\{[^}]*white-space: pre-wrap;/)
    })
})

describe('this chat’s diffs in the side panel', () => {
    it('wrap too', () => {
        const css = readFileSync('src/theme/tools.css', 'utf8')
        expect(css).toMatch(/\.saya-panel \.saya-diff-text,[^{]*\{[^}]*white-space: pre-wrap;/)
    })
})
