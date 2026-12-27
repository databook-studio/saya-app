import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { DiffView } from './DiffView'

describe('DiffView', () => {
    it('shows added and removed lines with text marks and counts', () => {
        render(<DiffView path="/w/a.md" oldText={'one\ntwo\n'} newText={'one\nTWO\nthree\n'} />)
        const figure = screen.getByRole('figure', { name: 'Changes to /w/a.md' })
        expect(figure).toHaveTextContent('+2')
        expect(figure).toHaveTextContent('-1')
        expect(screen.getByText('Removed:')).toBeInTheDocument()
        expect(figure).toHaveTextContent('TWO')
    })

    it('numbers no line: the engine does not say where in the file a change sits', () => {
        // An edit of line 2 arrives as the replaced text alone, so a count from 1 would be wrong.
        render(<DiffView path="/w/a.md" oldText="two" newText="TWO" />)
        const rows = screen.getByRole('figure').querySelectorAll('.saya-diff-row')
        expect(Array.from(rows).map(row => row.textContent)).toEqual([
            '-Removed: two',
            '+Added: TWO',
        ])
    })

    it('says so when nothing changed', () => {
        render(<DiffView path="/w/a.md" oldText="same" newText="same" />)
        expect(screen.getByText('No changes.')).toBeInTheDocument()
    })

    it('collapses unchanged runs', () => {
        const lines = Array.from({ length: 30 }, (_, i) => `l${i}`)
        render(
            <DiffView
                path="p"
                oldText={lines.join('\n')}
                newText={['x', ...lines.slice(1)].join('\n')}
            />
        )
        expect(screen.getByText(/unchanged lines/)).toBeInTheDocument()
    })

    it('does not render a diff that is too large', () => {
        render(<DiffView path="p" oldText={null} newText={'x'.repeat(300_000)} />)
        expect(screen.getByText('This change is too large to preview here.')).toBeInTheDocument()
    })
})

describe('DiffView: long diffs', () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `line ${i}`).join('\n')

    it('shows the first 400 lines and offers the rest', async () => {
        const onShowAll = vi.fn()
        render(
            <DiffView path="/w/big.md" oldText={null} newText={many(450)} onShowAll={onShowAll} />
        )
        expect(screen.getByText('line 399')).toBeInTheDocument()
        expect(screen.queryByText('line 400')).toBeNull()
        expect(screen.getByText('Showing the first 400 of 450 lines.')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Show all 450 lines' }))
        expect(onShowAll).toHaveBeenCalled()
    })

    it('says so, without a button, where there is nowhere to show it in full', () => {
        render(<DiffView path="/w/big.md" oldText={null} newText={many(450)} />)
        expect(screen.getByText('Showing the first 400 of 450 lines.')).toBeInTheDocument()
        expect(screen.queryByRole('button')).toBeNull()
    })

    it('shows a diff of exactly 400 lines whole', () => {
        render(<DiffView path="/w/big.md" oldText={null} newText={many(400)} onShowAll={vi.fn()} />)
        expect(screen.getByText('line 399')).toBeInTheDocument()
        expect(screen.queryByText(/Showing the first/)).toBeNull()
    })

    it('shows every line when no cap is asked for', () => {
        render(<DiffView path="/w/big.md" oldText={null} newText={many(450)} limit={Infinity} />)
        expect(screen.getByText('line 449')).toBeInTheDocument()
    })
})
