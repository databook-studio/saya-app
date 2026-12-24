import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { GitWriteHost } from '../panel/host-types'
import { BranchMenu } from './BranchMenu'

function write(over: Partial<GitWriteHost> = {}): GitWriteHost {
    let now: string | null = 'main'
    return {
        stage: vi.fn(),
        unstage: vi.fn(),
        stageAll: vi.fn(),
        commit: vi.fn(),
        lastCommit: vi.fn(),
        discard: vi.fn(),
        newBranch: vi.fn(async (_cwd: string, name: string) => (now = name)),
        branch: vi.fn(async () => now),
        branches: vi.fn(async () => ['main', 'feature/x']),
        switchBranch: vi.fn(async (_cwd: string, name: string) => (now = name)),
        ...over,
    } as unknown as GitWriteHost
}
const mount = (host: GitWriteHost | undefined, over: Record<string, unknown> = {}) => {
    const onNotice = vi.fn()
    render(<BranchMenu write={host} cwd="/w" running={false} onNotice={onNotice} {...over} />)
    return onNotice
}

describe('BranchMenu', () => {
    it('names the current branch', async () => {
        mount(write())
        expect(await screen.findByRole('button', { name: 'Branch: main' })).toBeInTheDocument()
    })

    it('is hidden outside a Git folder and without a host that can run git', async () => {
        const outside = write({ branch: vi.fn(async () => null) })
        mount(outside)
        await waitFor(() => expect(outside.branch).toHaveBeenCalled())
        expect(screen.queryByRole('button', { name: /Branch/ })).toBeNull()
    })

    it('renders nothing without a git host', () => {
        mount(undefined)
        expect(screen.queryByRole('button')).toBeNull()
    })

    it('lists local branches, switches to one and shows the new branch', async () => {
        const host = write()
        mount(host)
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        expect(await screen.findByRole('menuitem', { name: 'main' })).toHaveAttribute(
            'aria-disabled',
            'true'
        )
        await userEvent.click(screen.getByRole('menuitem', { name: 'feature/x' }))
        expect(host.switchBranch).toHaveBeenCalledWith('/w', 'feature/x')
        expect(await screen.findByRole('button', { name: 'Branch: feature/x' })).toBeVisible()
    })

    it('says why a switch was refused and keeps the current branch', async () => {
        const host = write({
            switchBranch: vi.fn(async () => {
                throw new Error('This folder has uncommitted changes; commit or discard them.')
            }),
        })
        const onNotice = mount(host)
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'feature/x' }))
        await waitFor(() =>
            expect(onNotice).toHaveBeenCalledWith(expect.stringMatching(/uncommitted/))
        )
        expect(screen.getByRole('button', { name: 'Branch: main' })).toBeVisible()
    })

    it('cannot switch while a turn runs', async () => {
        const host = write()
        mount(host, { running: true })
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        const item = await screen.findByRole('menuitem', { name: 'feature/x' })
        expect(item).toHaveAttribute('aria-disabled', 'true')
        expect(item).toHaveAttribute('title', 'Wait for the chat to finish before switching.')
        await userEvent.click(item)
        expect(host.switchBranch).not.toHaveBeenCalled()
    })

    it('creates a branch from the name typed', async () => {
        const host = write()
        mount(host)
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'New branch…' }))
        await userEvent.type(await screen.findByRole('textbox', { name: 'Branch name' }), 'fix/it')
        await userEvent.click(screen.getByRole('button', { name: 'Create branch' }))
        expect(host.newBranch).toHaveBeenCalledWith('/w', 'fix/it')
        expect(await screen.findByRole('button', { name: 'Branch: fix/it' })).toBeVisible()
    })

    it('offers a worktree only when the shell can make one', async () => {
        const onWorktree = vi.fn()
        mount(write(), { onWorktree })
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        await userEvent.click(
            await screen.findByRole('menuitem', { name: 'Work in a new worktree' })
        )
        expect(onWorktree).toHaveBeenCalledTimes(1)
    })

    it('has no worktree item by default', async () => {
        mount(write())
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        await screen.findByRole('menuitem', { name: 'New branch…' })
        expect(screen.queryByRole('menuitem', { name: 'Work in a new worktree' })).toBeNull()
    })
})
