import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GitChanges } from './GitChanges'
import type { GitHost } from './host-types'

const changes = [
    { path: 'a.md', status: 'M', added: 2, removed: 1 },
    { path: 'new.md', status: 'U', added: null, removed: null },
]

function git(
    over: Partial<GitHost> = {}
): GitHost & { status: ReturnType<typeof vi.fn>; diff: ReturnType<typeof vi.fn> } {
    return {
        status: vi.fn(async () => ({ changes, truncated: false })),
        diff: vi.fn(async () => ({ text: '@@ -1 +1 @@\n-old\n+new\n', truncated: false })),
        ...over,
    } as never
}

describe('GitChanges', () => {
    it('lists changed files with status letters and counts', async () => {
        render(<GitChanges git={git()} folder="/w" refreshKey={0} />)
        expect(await screen.findByText('a.md')).toBeInTheDocument()
        expect(screen.getByLabelText('Modified')).toHaveTextContent('M')
        expect(screen.getByLabelText('Untracked')).toBeInTheDocument()
        expect(screen.getByText('+2')).toBeInTheDocument()
        expect(screen.getByText('-1')).toBeInTheDocument()
        expect(screen.getAllByText(/^[+-]\d/)).toHaveLength(2)
    })

    it('shows the unified diff of the chosen file and asks for untracked ones as such', async () => {
        const host = git()
        render(<GitChanges git={host} folder="/w" refreshKey={0} />)
        await userEvent.click(await screen.findByRole('button', { name: /a\.md/ }))
        const diff = await screen.findByLabelText('Diff')
        expect(diff.textContent).toContain('+new')
        expect(host.diff).toHaveBeenCalledWith('/w', 'a.md', false)
        await userEvent.click(screen.getByRole('button', { name: /new\.md/ }))
        await screen.findByLabelText('Diff')
        expect(host.diff).toHaveBeenCalledWith('/w', 'new.md', true)
    })

    it('reads again on Refresh and when the refresh key changes', async () => {
        const host = git()
        const { rerender } = render(<GitChanges git={host} folder="/w" refreshKey={0} />)
        await screen.findByText('a.md')
        await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
        await screen.findByText('a.md')
        expect(host.status).toHaveBeenCalledTimes(2)
        rerender(<GitChanges git={host} folder="/w" refreshKey={1} />)
        await screen.findByText('a.md')
        expect(host.status).toHaveBeenCalledTimes(3)
    })

    it('says so when there is nothing to commit, and shows errors and caps as text', async () => {
        const { unmount } = render(
            <GitChanges
                git={git({ status: async () => ({ changes: [], truncated: false }) })}
                folder="/w"
                refreshKey={0}
            />
        )
        expect(await screen.findByText('No uncommitted changes.')).toBeInTheDocument()
        unmount()
        const failing = git({
            status: () => Promise.reject({ kind: 'workspace', message: 'not a git repository' }),
        })
        const second = render(<GitChanges git={failing} folder="/w" refreshKey={0} />)
        expect(await screen.findByText('not a git repository')).toBeInTheDocument()
        second.unmount()
        render(
            <GitChanges
                git={git({ status: async () => ({ changes, truncated: true }) })}
                folder="/w"
                refreshKey={0}
            />
        )
        expect(await screen.findByText('Showing the first 200 files.')).toBeInTheDocument()
    })

    it('notes a truncated diff', async () => {
        const host = git({ diff: async () => ({ text: '+x\n', truncated: true }) })
        render(<GitChanges git={host} folder="/w" refreshKey={0} />)
        await userEvent.click(await screen.findByRole('button', { name: /a\.md/ }))
        expect(await screen.findByText(/longer than the preview limit/)).toBeInTheDocument()
    })
})
