import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { buildSidebar } from '../state/sidebar-model'
import { toWorktreeMap } from '../state/worktrees'
import { Sidebar } from './Sidebar'
import type { WorktreeActions } from './types'
import { FEATURES } from '../../test/features'

const WT = '/data/worktrees/site/chat-1a2b'
const list = {
    status: 'ready' as const,
    items: [
        { sessionId: 'a', cwd: '/w/site', title: 'Plain chat', updatedAt: '2026-02-01T00:00:00Z' },
        { sessionId: 'b', cwd: WT, title: 'Isolated chat', updatedAt: '2026-03-01T00:00:00Z' },
    ],
}
const worktrees = toWorktreeMap([{ path: WT, branch: 'saya/chat-1a2b', repo: '/w/site' }])

function setup(over: { worktree?: WorktreeActions; removable?: boolean } = {}) {
    const onRemoveWorktree = vi.fn()
    const actions = {
        onOpen: vi.fn(),
        onRename: vi.fn(),
        onPin: vi.fn(),
        onArchive: vi.fn(),
        onDelete: vi.fn(),
        ...(over.removable === false ? {} : { onRemoveWorktree }),
    }
    const recent = ['/w/site', '/w/notes']
    render(
        <Sidebar
            controls={null}
            model={buildSidebar({
                list,
                open: [],
                current: WT,
                recent,
                meta: {},
                needsYou: new Set(),
                activeId: undefined,
                worktrees,
            })}
            list={list}
            activeId={undefined}
            recent={recent}
            features={FEATURES}
            engine={{ state: 'ready', name: 'SAYA', version: '0.5.8' }}
            disabled={false}
            banner={undefined}
            searchSignal={0}
            newChatSignal={0}
            shortcuts={{ search: '⌘K', newChat: '⌘N' }}
            open
            resizer={null}
            onNewIn={vi.fn()}
            actions={actions}
            onRetry={vi.fn()}
            onAbout={vi.fn()}
            onOpenFolder={vi.fn()}
            worktree={over.worktree}
        />
    )
    return { onRemoveWorktree }
}

describe('Sidebar: worktrees', () => {
    it('lists a worktree chat under its repository with a branch badge, and no folder of its own', () => {
        setup()
        const folder = screen.getByRole('region', { name: 'Folder site' })
        const row = within(folder).getByRole('button', { name: /^Isolated chat/ })
        expect(within(row).getByText('chat-1a2b')).toBeInTheDocument()
        expect(within(folder).getByRole('button', { name: /^Plain chat/ })).toBeInTheDocument()
        expect(
            within(within(folder).getByRole('button', { name: /^Plain chat/ })).queryByText(/chat-/)
        ).toBeNull()
        expect(screen.queryByRole('region', { name: 'Folder chat-1a2b' })).toBeNull()
    })

    it('offers a worktree chat in the New chat menu and the folder row for repositories only', async () => {
        const onNew = vi.fn()
        setup({ worktree: { isRepo: cwd => cwd === '/w/site', onNew } })
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        expect(screen.getByRole('menuitem', { name: 'notes' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'notes in a worktree' })).toBeNull()
        await userEvent.click(screen.getByRole('menuitem', { name: 'site in a worktree' }))
        expect(onNew).toHaveBeenCalledWith('/w/site')
        const inRow = screen.getByRole('button', { name: 'New chat in site in a worktree' })
        expect(inRow.title).toMatch(/project's Git hooks are not run/)
        await userEvent.click(inRow)
        expect(onNew).toHaveBeenCalledTimes(2)
        expect(screen.queryByRole('button', { name: 'New chat in notes in a worktree' })).toBeNull()
    })

    it('shows no worktree items when the host cannot make worktrees', async () => {
        setup()
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        expect(screen.queryByRole('menuitem', { name: /worktree/ })).toBeNull()
        expect(screen.queryByRole('button', { name: /in a worktree/ })).toBeNull()
    })

    it('puts Remove worktree… on worktree chats only', async () => {
        const { onRemoveWorktree } = setup()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Plain chat' }))
        expect(screen.queryByRole('menuitem', { name: /Remove worktree/ })).toBeNull()
        await userEvent.keyboard('{Escape}')
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Isolated chat' }))
        await userEvent.click(screen.getByRole('menuitem', { name: /Remove worktree/ }))
        expect(onRemoveWorktree).toHaveBeenCalledWith('b')
    })

    it('hides Remove worktree… when the host cannot remove', async () => {
        setup({ removable: false })
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Isolated chat' }))
        expect(screen.queryByRole('menuitem', { name: /Remove worktree/ })).toBeNull()
    })
})
