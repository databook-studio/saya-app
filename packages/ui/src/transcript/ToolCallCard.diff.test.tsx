import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ToolCallView } from '../state/types'
import { ToolCallCard } from './ToolCallCard'

const edit = (over: Partial<ToolCallView> = {}): ToolCallView => ({
    id: 't1',
    title: 'Edit a.md',
    kind: 'edit',
    status: 'completed',
    content: [{ type: 'diff', path: '/w/a.md', oldText: 'a\n', newText: 'b\n' }],
    locations: [],
    ...over,
})

describe('ToolCallCard: the inline diff', () => {
    it('shows the diff of an edit under its line without opening the card', () => {
        render(<ToolCallCard tool={edit()} settled />)
        const diff = screen.getByRole('figure', { name: 'Changes to /w/a.md' })
        expect(diff).toHaveTextContent('b')
        expect(screen.getByRole('button', { name: /Edit a\.md/ })).toHaveTextContent('+1')
    })

    it('hides and shows the diff on request', async () => {
        render(<ToolCallCard tool={edit()} settled />)
        const toggle = screen.getByRole('button', { name: 'Hide changes to /w/a.md' })
        expect(toggle).toHaveAttribute('aria-expanded', 'true')
        await userEvent.click(toggle)
        expect(screen.queryByRole('figure')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Show changes to /w/a.md' }))
        expect(screen.getByRole('figure', { name: 'Changes to /w/a.md' })).toBeInTheDocument()
    })

    it('shows nothing extra when the engine sent no diff', () => {
        render(<ToolCallCard tool={edit({ content: [] })} settled />)
        expect(screen.queryByRole('figure')).toBeNull()
        expect(screen.queryByRole('button', { name: /changes to/i })).toBeNull()
    })

    it('opens the Changes pane on that file when a long diff is shown in full', async () => {
        const onShowChange = vi.fn()
        const many = Array.from({ length: 450 }, (_, i) => `line ${i}`).join('\n')
        render(
            <ToolCallCard
                tool={edit({
                    content: [{ type: 'diff', path: '/w/big.md', oldText: null, newText: many }],
                })}
                settled
                onShowChange={onShowChange}
            />
        )
        await userEvent.click(screen.getByRole('button', { name: 'Show all 450 lines' }))
        expect(onShowChange).toHaveBeenCalledWith('/w/big.md')
    })

    it('does not repeat the diff inside the opened card', async () => {
        render(<ToolCallCard tool={edit()} settled />)
        await userEvent.click(screen.getByRole('button', { name: /Edit a\.md/ }))
        expect(screen.getAllByRole('figure')).toHaveLength(1)
    })
})
