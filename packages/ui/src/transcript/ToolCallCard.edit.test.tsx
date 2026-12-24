import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { emptySession } from '../state/session-view'
import { sessionReducer } from '../state/reducer'
import type { ToolCallView } from '../state/types'
import { ToolCallCard } from './ToolCallCard'

const diff = { type: 'diff' as const, path: 'a.md', oldText: 'one\n', newText: 'two\n' }
const tool = (status: ToolCallView['status']): ToolCallView => ({
    id: 'e1',
    title: 'Edit a.md',
    kind: 'edit',
    status,
    content: [diff],
    locations: [],
})

describe('an edit in the transcript', () => {
    it.each(['pending', 'in_progress', 'completed'] as const)(
        'is one folded row while %s, opened by its own toggle',
        async status => {
            render(<ToolCallCard tool={tool(status)} settled={status === 'completed'} />)
            expect(screen.getAllByRole('button', { expanded: false })).toHaveLength(1)
            expect(screen.queryByRole('figure')).toBeNull()
            await userEvent.click(screen.getByRole('button', { name: /Edit a\.md/ }))
            expect(screen.getAllByRole('figure')).toHaveLength(1)
            expect(screen.getByText('two')).toBeInTheDocument()
        }
    )

    it('keeps its diff when the finished call reports only words', () => {
        const update = (status: 'pending' | 'completed' | 'failed', content: unknown) => ({
            type: 'update' as const,
            update: {
                sessionUpdate: status === 'pending' ? 'tool_call' : 'tool_call_update',
                toolCallId: 'e1',
                title: 'Edit a.md',
                kind: 'edit',
                status,
                content,
            },
        })
        const words = [{ type: 'content', content: { type: 'text', text: 'a.md written' } }]
        const start = sessionReducer(emptySession('s', '/w'), update('pending', [diff]) as never)
        const done = sessionReducer(start, update('completed', words) as never)
        expect(done.tools['e1']!.content).toEqual([diff, ...words])
        const refused = sessionReducer(start, update('failed', words) as never)
        expect(refused.tools['e1']!.content).toEqual(words)
    })
})
