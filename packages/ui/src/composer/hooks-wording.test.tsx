import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { GitBranchBar } from '../panel/GitBranchBar'
import type { GitWriteHost } from '../panel/host-types'
import { NewChatMenu } from '../sidebar/NewChatMenu'
import { BranchMenu } from './BranchMenu'

const NOT_RUN = /project's Git hooks are not run/

const write = {
    branch: vi.fn(async () => 'main'),
    branches: vi.fn(async () => ['main', 'feature/x']),
    lastCommit: vi.fn(async () => null),
} as unknown as GitWriteHost

describe('where a branch is switched or a worktree made', () => {
    it('the branch menu says the hooks are not run', async () => {
        render(
            <BranchMenu
                write={write}
                cwd="/w"
                running={false}
                onNotice={() => undefined}
                onWorktree={() => undefined}
            />
        )
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        for (const name of ['feature/x', 'New branch…', 'Work in a new worktree'])
            expect(await screen.findByRole('menuitem', { name })).toHaveAttribute(
                'title',
                expect.stringMatching(NOT_RUN)
            )
    })

    it('the new branch form in Changes says it', async () => {
        render(
            <GitBranchBar write={write} folder="/w" refreshKey={0} onChanged={() => undefined} />
        )
        await userEvent.click(screen.getByRole('button', { name: 'New branch…' }))
        expect(screen.getByText(NOT_RUN)).toBeInTheDocument()
    })

    it('the new chat menu says it for a worktree', async () => {
        render(
            <NewChatMenu
                recent={['/w/app']}
                onNewIn={() => undefined}
                onChooseFolder={undefined}
                worktree={{ isRepo: () => true, onNew: () => undefined }}
                openSignal={1}
                disabled={false}
                shortcut="N"
            />
        )
        await userEvent.click(screen.getByRole('button', { name: /New chat/ }))
        expect(await screen.findByRole('menuitem', { name: 'app in a worktree' })).toHaveAttribute(
            'title',
            expect.stringMatching(NOT_RUN)
        )
    })
})
