import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PatchView } from './PatchView'

const PATCH = '@@ -10,2 +10,2 @@\n keep\n-old\n+new\n'

describe('PatchView: comments', () => {
    it('offers no comment button where the host has nowhere to put one', () => {
        render(<PatchView path="a.md" text={PATCH} truncated={false} />)
        expect(screen.queryByRole('button')).toBeNull()
    })

    it('offers a button per numbered line, and none on the hunk header', () => {
        render(<PatchView path="a.md" text={PATCH} truncated={false} onComment={vi.fn()} />)
        expect(screen.getAllByRole('button')).toHaveLength(3)
        expect(screen.getByRole('button', { name: 'Comment on line 10' })).toBeInTheDocument()
        expect(
            screen.getByRole('button', { name: 'Comment on removed line 11' })
        ).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Comment on line 11' })).toBeInTheDocument()
    })

    it('hands the quoted reference and the comment over, and closes the form', async () => {
        const onComment = vi.fn()
        render(<PatchView path="src/a.md" text={PATCH} truncated={false} onComment={onComment} />)
        await userEvent.click(screen.getByRole('button', { name: 'Comment on line 11' }))
        await userEvent.type(
            screen.getByRole('textbox', { name: 'Comment on line 11' }),
            'Rename it'
        )
        await userEvent.click(screen.getByRole('button', { name: 'Add comment' }))
        expect(onComment).toHaveBeenCalledWith('> `src/a.md:11` +new\nRename it')
        expect(screen.queryByRole('textbox')).toBeNull()
    })

    it('comments on a removed line by its old number', async () => {
        const onComment = vi.fn()
        render(<PatchView path="a.md" text={PATCH} truncated={false} onComment={onComment} />)
        await userEvent.click(screen.getByRole('button', { name: 'Comment on removed line 11' }))
        await userEvent.type(screen.getByRole('textbox'), 'why?')
        await userEvent.click(screen.getByRole('button', { name: 'Add comment' }))
        expect(onComment).toHaveBeenCalledWith('> `a.md:11 (removed)` -old\nwhy?')
    })

    it('will not add an empty comment, and cancel and Escape drop the form', async () => {
        const onComment = vi.fn()
        render(<PatchView path="a.md" text={PATCH} truncated={false} onComment={onComment} />)
        await userEvent.click(screen.getByRole('button', { name: 'Comment on line 10' }))
        expect(screen.getByRole('button', { name: 'Add comment' })).toBeDisabled()
        await userEvent.type(screen.getByRole('textbox'), '   ')
        expect(screen.getByRole('button', { name: 'Add comment' })).toBeDisabled()
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(screen.queryByRole('textbox')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Comment on line 10' }))
        await userEvent.keyboard('{Escape}')
        expect(screen.queryByRole('textbox')).toBeNull()
        expect(onComment).not.toHaveBeenCalled()
    })

    it('still shows the diff text and the truncation note', () => {
        render(<PatchView path="a.md" text={PATCH} truncated onComment={vi.fn()} />)
        expect(screen.getByLabelText('Diff').textContent).toContain('+new')
        expect(screen.getByText(/longer than the preview limit/)).toBeInTheDocument()
    })
})
