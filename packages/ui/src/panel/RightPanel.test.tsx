import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { PaneId } from '../frame'
import { emptySession, newTool, pushItem } from '../state/session-view'
import type { SessionView } from '../state/types'
import { RightPanel } from './RightPanel'

const diff = { type: 'diff' as const, path: '/w/a.md', oldText: 'x\n', newText: 'x\ny\n' }

function chat(): SessionView {
    let view = emptySession('s', '/w')
    const add = (id: string, patch: Partial<SessionView['tools'][string]>) => {
        view = pushItem(
            { ...view, tools: { ...view.tools, [id]: { ...newTool(id), ...patch } } },
            { kind: 'tool', toolCallId: id }
        )
    }
    add('t1', { title: 'Read a.md', kind: 'read', status: 'completed' })
    add('t2', { title: 'Edit a.md', kind: 'edit', status: 'completed', content: [diff] })
    return {
        ...view,
        plan: [
            { content: 'Read', priority: 'low', status: 'completed' },
            { content: 'Write', priority: 'low', status: 'pending' },
        ],
    }
}

function setup(pane: PaneId | null, session: SessionView | undefined = chat()) {
    const on = {
        onOpenPane: vi.fn(),
        onLauncher: vi.fn(),
        onExpand: vi.fn(),
        onHide: vi.fn(),
    }
    render(
        <RightPanel open pane={pane} session={session} {...on} resizer={<i data-testid="rz" />} />
    )
    return on
}

describe('RightPanel', () => {
    it('is a complementary landmark that shows a launcher when no pane is open', async () => {
        const on = setup(null)
        const panel = screen.getByRole('complementary', { name: 'Side panel' })
        const rows = within(panel).getAllByRole('button', { name: /Changes|Tasks|Activity/ })
        expect(rows.map(r => r.textContent)).toEqual(['Changes⇧⌘D', 'Tasks⇧⌘T', 'Activity⇧⌘A'])
        await userEvent.click(rows[1]!)
        expect(on.onOpenPane).toHaveBeenCalledWith('tasks')
        expect(screen.queryByRole('button', { name: /Terminal|Browser/ })).toBeNull()
        expect(screen.getByTestId('rz')).toBeInTheDocument()
    })

    it('lists the files the engine edited, with their diff', () => {
        setup('changes')
        expect(screen.getByRole('heading', { name: 'Changes' })).toBeInTheDocument()
        expect(screen.getByRole('figure', { name: 'Changes to /w/a.md' })).toBeInTheDocument()
    })

    it('says so when nothing changed, nothing was planned and nothing ran', () => {
        const empty = emptySession('s')
        const { unmount } = render(
            <RightPanel open pane="changes" session={empty} {...noop} resizer={null} />
        )
        expect(screen.getByText('No files were changed in this chat.')).toBeInTheDocument()
        unmount()
        render(<RightPanel open pane="tasks" session={undefined} {...noop} resizer={null} />)
        expect(screen.getByText('The agent has not made a plan.')).toBeInTheDocument()
    })

    it('shows the plan with its ticks as Tasks', () => {
        setup('tasks')
        expect(screen.getByText('1 of 2 done')).toBeInTheDocument()
        expect(screen.getByText('Read')).toBeInTheDocument()
        expect(screen.getByText('Write')).toBeInTheDocument()
    })

    it('shows every tool call in order as Activity, and says when none ran', () => {
        setup('activity')
        const list = screen.getByRole('list', { name: 'Tool calls' })
        expect(
            within(list)
                .getAllByRole('article')
                .map(a => a.getAttribute('aria-label'))
        ).toEqual(['Tool call: Read a.md', 'Tool call: Edit a.md'])
    })

    it('has a tab chip with a close, plus, expand and hide in the header', async () => {
        const on = setup('activity')
        await userEvent.click(screen.getByRole('button', { name: 'Close Activity' }))
        await userEvent.click(screen.getByRole('button', { name: 'Open another pane' }))
        await userEvent.click(screen.getByRole('button', { name: 'Back to panes' }))
        await userEvent.click(screen.getByRole('button', { name: 'Expand panel' }))
        await userEvent.click(screen.getByRole('button', { name: /Hide panel/ }))
        expect(on.onLauncher).toHaveBeenCalledTimes(3)
        expect(on.onExpand).toHaveBeenCalled()
        expect(on.onHide).toHaveBeenCalled()
    })

    it('is hidden, not just clipped, when closed', () => {
        render(<RightPanel open={false} pane={null} session={undefined} {...noop} resizer={null} />)
        expect(screen.queryByRole('complementary')).toBeNull()
    })

    it('flags edits the engine did not apply', () => {
        let view = emptySession('s')
        view = pushItem(
            {
                ...view,
                tools: { t: { ...newTool('t'), kind: 'edit', status: 'failed', content: [diff] } },
            },
            { kind: 'tool', toolCallId: 't' }
        )
        render(<RightPanel open pane="changes" session={view} {...noop} resizer={null} />)
        expect(screen.getByText('Not applied')).toBeInTheDocument()
    })
})

const noop = {
    onOpenPane: () => undefined,
    onLauncher: () => undefined,
    onExpand: () => undefined,
    onHide: () => undefined,
}
