import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GitChanges } from './GitChanges'
import type { GitChange, GitHost, GitWriteHost } from './host-types'

const base: GitChange[] = [
    { path: 'a.md', status: 'M', added: 2, removed: 1, staged: false, unstaged: true },
    { path: 'b.md', status: 'M', added: 1, removed: 0, staged: true, unstaged: false },
    { path: 'c.md', status: 'M', added: 1, removed: 1, staged: true, unstaged: true },
    { path: 'new.md', status: 'U', added: null, removed: null, staged: false, unstaged: true },
]

function setup(changes: GitChange[] = base, over: Partial<GitWriteHost> = {}) {
    const write = {
        stage: vi.fn(async () => undefined),
        unstage: vi.fn(async () => undefined),
        stageAll: vi.fn(async () => undefined),
        commit: vi.fn(async () => ({ sha: 'abc1234', subject: 'Add things' })),
        lastCommit: vi.fn(async () => ({ sha: '0000001', subject: 'Earlier work' })),
        discard: vi.fn(async () => true),
        newBranch: vi.fn(async (_cwd: string, name: string) => name),
        branch: vi.fn(async () => 'main'),
        ...over,
    }
    const git = {
        status: vi.fn(async () => ({ changes, truncated: false })),
        diff: vi.fn(async () => ({ text: '', truncated: false })),
        write,
    } as unknown as GitHost
    render(<GitChanges git={git} folder="/w" refreshKey={0} />)
    return { write, git: git as GitHost & { status: ReturnType<typeof vi.fn> } }
}

describe('GitChanges: staging', () => {
    it('ticks what is staged and stages or unstages one file from its box', async () => {
        const { write } = setup()
        const a = await screen.findByRole('checkbox', { name: 'Stage a.md' })
        expect(a).not.toBeChecked()
        expect(screen.getByRole('checkbox', { name: 'Stage b.md' })).toBeChecked()
        await userEvent.click(a)
        expect(write.stage).toHaveBeenCalledWith('/w', ['a.md'])
        await userEvent.click(screen.getByRole('checkbox', { name: 'Stage b.md' }))
        expect(write.unstage).toHaveBeenCalledWith('/w', ['b.md'])
    })

    it('stages the rest of a partly staged file instead of unstaging it', async () => {
        const { write } = setup()
        const c = await screen.findByRole('checkbox', { name: 'Stage c.md' })
        expect((c as HTMLInputElement).indeterminate).toBe(true)
        await userEvent.click(c)
        expect(write.stage).toHaveBeenCalledWith('/w', ['c.md'])
        expect(write.unstage).not.toHaveBeenCalled()
    })

    it('stages everything with Stage all and reads the list again', async () => {
        const { write, git } = setup()
        await screen.findByText('a.md')
        const reads = git.status.mock.calls.length
        await userEvent.click(screen.getByRole('button', { name: 'Stage all' }))
        expect(write.stageAll).toHaveBeenCalledWith('/w')
        await waitFor(() => expect(git.status.mock.calls.length).toBeGreaterThan(reads))
    })

    it('shows git’s error and keeps the box as it was when staging fails', async () => {
        setup(base, {
            stage: () => Promise.reject({ kind: 'workspace', message: 'index.lock exists' }),
        })
        await userEvent.click(await screen.findByRole('checkbox', { name: 'Stage a.md' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('index.lock exists')
    })

    it('has no boxes or actions on a read-only host', async () => {
        const git = {
            status: async () => ({ changes: base, truncated: false }),
            diff: async () => ({ text: '', truncated: false }),
        } as GitHost
        render(<GitChanges git={git} folder="/w" refreshKey={0} />)
        await screen.findByText('a.md')
        expect(screen.queryByRole('checkbox')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Stage all' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'New branch…' })).toBeNull()
        expect(screen.queryByLabelText('Commit message')).toBeNull()
    })
})

describe('GitChanges: commit', () => {
    it('is off until something is staged and a message is written, and says hooks do not run', async () => {
        const { write } = setup([base[0]!])
        await screen.findByText('a.md')
        const button = screen.getByRole('button', { name: /^Commit/ })
        expect(button).toBeDisabled()
        expect(button).toHaveAttribute('title', 'Commit hooks are not run by the app.')
        expect(screen.getByText('Commit hooks are not run by the app.')).toBeInTheDocument()
        await userEvent.type(screen.getByLabelText('Commit message'), 'Words')
        expect(button).toBeDisabled()
        expect(write.commit).not.toHaveBeenCalled()
    })

    it('commits the staged files with the message, clears it and shows the last commit', async () => {
        const { write } = setup()
        await screen.findByText('Earlier work')
        const button = screen.getByRole('button', { name: /^Commit/ })
        expect(button).toBeDisabled()
        await userEvent.type(screen.getByLabelText('Commit message'), 'Add things')
        expect(button).toBeEnabled()
        vi.mocked(write.lastCommit).mockResolvedValue({ sha: 'abc1234', subject: 'Add things' })
        await userEvent.click(button)
        expect(write.commit).toHaveBeenCalledWith('/w', 'Add things')
        expect(await screen.findByText('abc1234')).toBeInTheDocument()
        expect(screen.getByLabelText('Commit message')).toHaveValue('')
    })

    it('keeps the message and shows git’s error when the commit fails', async () => {
        setup(base, {
            commit: () =>
                Promise.reject({ kind: 'workspace', message: 'Please tell me who you are.' }),
        })
        await userEvent.type(await screen.findByLabelText('Commit message'), 'Add things')
        await userEvent.click(screen.getByRole('button', { name: /^Commit/ }))
        expect(await screen.findByText('Please tell me who you are.')).toBeInTheDocument()
        expect(screen.getByLabelText('Commit message')).toHaveValue('Add things')
    })
})

describe('GitChanges: discard and branches', () => {
    it('offers Discard for tracked files only and lets the host ask the user', async () => {
        const { write } = setup()
        await screen.findByText('a.md')
        expect(screen.queryByRole('button', { name: 'Discard changes to new.md' })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Discard changes to a.md' }))
        expect(write.discard).toHaveBeenCalledWith('/w', 'a.md')
    })

    it('does nothing visible when the user declines the host’s question', async () => {
        const { write, git } = setup(base, { discard: vi.fn(async () => false) })
        await screen.findByText('a.md')
        await userEvent.click(screen.getByRole('button', { name: 'Discard changes to a.md' }))
        await waitFor(() => expect(write.discard).toHaveBeenCalled())
        expect(screen.queryByRole('alert')).toBeNull()
        expect(git.status).toHaveBeenCalled()
    })

    it('shows the branch and creates a new one, showing the host’s refusal for a bad name', async () => {
        const { write } = setup(base, {
            newBranch: vi
                .fn()
                .mockRejectedValueOnce({
                    kind: 'denied',
                    message: 'that is not a valid branch name',
                })
                .mockResolvedValueOnce('feature/x'),
        })
        expect(await screen.findByText('main')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'New branch…' }))
        const create = screen.getByRole('button', { name: 'Create branch' })
        expect(create).toBeDisabled()
        await userEvent.type(screen.getByLabelText('Branch name'), 'bad name')
        await userEvent.click(create)
        expect(await screen.findByText('that is not a valid branch name')).toBeInTheDocument()
        await userEvent.clear(screen.getByLabelText('Branch name'))
        await userEvent.type(screen.getByLabelText('Branch name'), 'feature/x')
        await userEvent.click(screen.getByRole('button', { name: 'Create branch' }))
        expect(write.newBranch).toHaveBeenLastCalledWith('/w', 'feature/x')
        await waitFor(() => expect(screen.queryByLabelText('Branch name')).toBeNull())
    })
})
