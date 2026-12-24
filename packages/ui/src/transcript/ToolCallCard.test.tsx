import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ToolCallView } from '../state/types'
import { describeInput, ToolCallCard } from './ToolCallCard'

const tool = (extra: Partial<ToolCallView> = {}): ToolCallView => ({
    id: 't1',
    title: 'Read notes.md',
    kind: 'read',
    status: 'completed',
    content: [],
    locations: [],
    ...extra,
})
const text = (t: string) => ({
    type: 'content' as const,
    content: { type: 'text' as const, text: t },
})

const expand = () => userEvent.click(screen.getByRole('button', { name: /Read notes\.md/ }))

describe('ToolCallCard', () => {
    it.each([
        ['pending', 'Waiting'],
        ['in_progress', 'Running'],
        ['completed', 'Done'],
        ['failed', 'Failed'],
    ] as const)('labels %s as %s, in words and not only colour', (status, label) => {
        render(<ToolCallCard tool={tool({ status })} settled={false} />)
        expect(screen.getByText(label)).toBeInTheDocument()
        expect(screen.getByRole('article', { name: 'Tool call: Read notes.md' })).toHaveAttribute(
            'data-status',
            status
        )
    })

    it('says Stopped for a call the engine left open once the turn is over', () => {
        render(<ToolCallCard tool={tool({ status: 'in_progress' })} settled />)
        expect(screen.getByText('Stopped')).toBeInTheDocument()
    })

    it('is collapsed to one line until clicked, and says so', async () => {
        render(<ToolCallCard tool={tool({ content: [text('hello')] })} settled />)
        const head = screen.getByRole('button', { name: /Read notes\.md/ })
        expect(head).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByLabelText('Output of Read notes.md')).toBeNull()
        await userEvent.click(head)
        expect(head).toHaveAttribute('aria-expanded', 'true')
        await userEvent.click(head)
        expect(screen.queryByLabelText('Output of Read notes.md')).toBeNull()
    })

    it('offers to show the call in the Activity pane only when asked to', async () => {
        const onShow = vi.fn()
        const { rerender } = render(<ToolCallCard tool={tool()} settled />)
        await expand()
        expect(screen.queryByRole('button', { name: 'Show in Activity' })).toBeNull()
        rerender(<ToolCallCard tool={tool()} settled onShowInPanel={onShow} />)
        await userEvent.click(screen.getByRole('button', { name: 'Show in Activity' }))
        expect(onShow).toHaveBeenCalled()
    })

    it('keeps a finished status even after the turn ends', () => {
        render(<ToolCallCard tool={tool({ status: 'completed' })} settled />)
        expect(screen.getByText('Done')).toBeInTheDocument()
    })

    it('lists the files the call names, with lines', async () => {
        render(
            <ToolCallCard
                tool={tool({ locations: [{ path: '/w/a.md', line: 4 }, { path: '/w/b.md' }] })}
                settled
            />
        )
        await expand()
        const files = within(screen.getByRole('list', { name: 'Files' }))
        expect(files.getByText('/w/a.md:4')).toBeInTheDocument()
        expect(files.getByText('/w/b.md')).toBeInTheDocument()
    })

    it('collapses long output to a preview and expands on request', async () => {
        const output = Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n')
        render(<ToolCallCard tool={tool({ content: [text(output)] })} settled />)
        await expand()
        const block = screen.getByLabelText('Output of Read notes.md')
        expect(block).toHaveTextContent('line 3')
        expect(block).not.toHaveTextContent('line 4')
        const toggle = screen.getByRole('button', { name: /Show more \(6 more lines\)/ })
        expect(toggle).toHaveAttribute('aria-expanded', 'false')
        await userEvent.click(toggle)
        expect(block).toHaveTextContent('line 9')
        expect(screen.getByRole('button', { name: 'Show less' })).toHaveAttribute(
            'aria-expanded',
            'true'
        )
    })

    it('shows short output without a toggle', async () => {
        render(<ToolCallCard tool={tool({ content: [text('ok')] })} settled />)
        await expand()
        expect(screen.getByLabelText('Output of Read notes.md')).toHaveTextContent('ok')
        expect(screen.queryByRole('button', { name: /Show/ })).toBeNull()
    })

    it('cuts very long output when expanded', async () => {
        render(
            <ToolCallCard
                tool={tool({ content: [text(`a\n${'x'.repeat(70_000)}\nb\nc\nd\ne`)] })}
                settled
            />
        )
        await expand()
        await userEvent.click(screen.getByRole('button', { name: /Show more/ }))
        expect(screen.getByText('Output is cut here. The engine has the rest.')).toBeInTheDocument()
    })

    it("puts the engine's arguments behind a disclosure", async () => {
        render(<ToolCallCard tool={tool({ rawInput: { path: 'a.md' } })} settled />)
        await expand()
        expect(screen.getByText('Arguments')).toBeInTheDocument()
        expect(screen.getByText(/"path": "a.md"/)).toBeInTheDocument()
    })

    it('renders hostile output as plain text', async () => {
        const { container } = render(
            <ToolCallCard
                tool={tool({ content: [text('<img src=x onerror=alert(1)>')] })}
                settled
            />
        )
        await expand()
        expect(container.querySelector('img')).toBeNull()
        expect(container).toHaveTextContent('<img src=x onerror=alert(1)>')
    })
})

describe('describeInput', () => {
    it('handles missing, string and object input, and bounds it', () => {
        expect(describeInput(undefined)).toBe('')
        expect(describeInput(null)).toBe('')
        expect(describeInput('ls')).toBe('ls')
        expect(describeInput({ a: 1 })).toBe('{\n  "a": 1\n}')
        expect(describeInput('x'.repeat(20_000))).toHaveLength(8 * 1024)
    })
})
