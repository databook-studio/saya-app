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
    const openRow = () => userEvent.click(screen.getByRole('button', { name: /(Edit|a\.md)/ }))

    it('counts the change on the row and shows the diff once the row is opened', async () => {
        render(<ToolCallCard tool={edit()} settled />)
        expect(screen.getByRole('button', { name: /Edit a\.md/ })).toHaveTextContent('+1')
        expect(screen.queryByRole('figure')).toBeNull()
        await openRow()
        expect(screen.getByRole('figure', { name: 'Changes to /w/a.md' })).toHaveTextContent('b')
        await openRow()
        expect(screen.queryByRole('figure')).toBeNull()
    })

    it('shows nothing extra when the engine sent no diff', () => {
        render(<ToolCallCard tool={edit({ content: [] })} settled />)
        expect(screen.queryByRole('figure')).toBeNull()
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
        await openRow()
        await userEvent.click(screen.getByRole('button', { name: 'Show all 450 lines' }))
        expect(onShowChange).toHaveBeenCalledWith('/w/big.md')
    })
})
