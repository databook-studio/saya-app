import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { historyEngine, saved } from '../../test/history-engine'
import { memory } from '../../test/no-folder-shell'
import { storeFor } from '../state/hooks'
import type { CopyHolds } from '../state/worktrees'
import { ChatShell } from './ChatShell'

const REPO = '/work/notes'
const COPY = '/copies/notes/fix-1a2b'
const CLEAN = { changedFiles: 0, unmergedCommits: 0 }

async function mount(holds: CopyHolds, others: boolean | 'helper' = false) {
    const records = saved(3)
    records[1] = { ...records[1]!, cwd: COPY }
    if (others) records[2] = { ...records[2]!, cwd: COPY }
    if (others === 'helper')
        Object.assign(records[2]!, { _meta: { saya: { parentSessionId: 'c2' } } })
    const made = historyEngine(records)
    const worktrees = {
        create: vi.fn(),
        list: vi.fn(async () => [{ path: COPY, branch: 'saya/fix-1a2b', repo: REPO }]),
        remove: vi.fn(async () => true),
        state: vi.fn(async () => holds),
        removeClean: vi.fn(async () => true),
    }
    const host = { openExternal: vi.fn(), metadata: memory({}), memory: memory({}), worktrees }
    // As after sending the first message of a chat in its own copy.
    render(<ChatShell client={made.client} host={host} workspace={COPY} />)
    const store = storeFor(made.client)
    await waitFor(() => expect(store.getSnapshot().list.status).toBe('ready'))
    await waitFor(() => expect(worktrees.list).toHaveBeenCalled())
    const nav = () => within(screen.getByRole('navigation', { name: 'Sessions' }))
    // The chat in view is the one that works in the copy.
    await userEvent.click(await nav().findByRole('button', { name: /^Chat 2/ }))
    await waitFor(() => expect(store.getSnapshot().sessions['c2']).toBeDefined())
    await userEvent.click(nav().getByRole('button', { name: 'Actions for Chat 2' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /^Delete/ }))
    const dialog = await screen.findByRole('alertdialog')
    const remove = () => userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }))
    return { ...made, store, worktrees, dialog, remove }
}

describe('deleting a chat that worked in its own copy', () => {
    it('offers to remove a copy that holds nothing, and does so only if asked', async () => {
        const s = await mount(CLEAN)
        const also = within(s.dialog).getByRole('checkbox', { name: 'Also remove its copy' })
        expect(also).not.toBeChecked()
        await userEvent.click(also)
        await s.remove()
        await waitFor(() => expect(s.worktrees.removeClean).toHaveBeenCalledWith(COPY))
        expect(s.worktrees.remove).not.toHaveBeenCalled()
    })

    it('keeps it when not asked, and opens the next chat in the project', async () => {
        const s = await mount(CLEAN)
        await s.remove()
        await waitFor(() => expect(s.engine.count('session/delete')).toBe(1))
        await waitFor(() => expect(s.store.getSnapshot().workspace).toBe(REPO))
        expect(s.worktrees.removeClean).not.toHaveBeenCalled()
    })

    it('says what a copy with work in it holds, and offers nothing', async () => {
        const s = await mount({ changedFiles: 2, unmergedCommits: 1 })
        expect(s.dialog).toHaveTextContent(
            'It holds 2 files with uncommitted changes and 1 commit on no other branch.'
        )
        expect(within(s.dialog).queryByRole('checkbox')).toBeNull()
    })

    it('names the ignored files that removing it takes, before it is chosen', async () => {
        const s = await mount({ ...CLEAN, ignored: ['secrets.env', 'data/'], ignoredMore: 4 })
        expect(s.dialog).toHaveTextContent(
            'Removing its copy also deletes files Git ignores in it: secrets.env, data/ and 4 more.'
        )
        expect(within(s.dialog).getByRole('checkbox')).not.toBeChecked()
    })

    it('does not count its own helpers, which go with it', async () => {
        const s = await mount(CLEAN, 'helper')
        expect(within(s.dialog).getByRole('checkbox')).not.toBeChecked()
        expect(s.dialog).not.toHaveTextContent('Another chat')
        await s.remove()
        await waitFor(() => expect(s.engine.count('session/delete')).toBe(1))
        const nav = within(screen.getByRole('navigation', { name: 'Sessions' }))
        await waitFor(() => expect(nav.queryByRole('button', { name: /^Chat 2/ })).toBeNull())
        expect(nav.queryByRole('button', { name: /^Chat 3/ })).toBeNull()
        expect(nav.getByRole('button', { name: /^Chat 1/ })).toBeInTheDocument()
    })

    it('offers nothing while another chat uses the copy', async () => {
        const s = await mount(CLEAN, true)
        expect(within(s.dialog).queryByRole('checkbox')).toBeNull()
        expect(s.dialog).toHaveTextContent('Another chat uses the same copy.')
    })
})

describe('copies left without a chat', () => {
    it('are listed in Settings, under Chats', async () => {
        const made = historyEngine(saved(1))
        const worktrees = {
            create: vi.fn(),
            list: vi.fn(async () => [{ path: COPY, branch: 'saya/fix-1a2b', repo: REPO }]),
            remove: vi.fn(),
            state: vi.fn(async () => ({ ...CLEAN, ignored: ['secrets.env'], ignoredMore: 0 })),
            removeClean: vi.fn(async () => true),
            reveal: vi.fn(async () => undefined),
        }
        const host = { openExternal: vi.fn(), metadata: memory({}), memory: memory({}), worktrees }
        render(<ChatShell client={made.client} host={host} workspace={REPO} />)
        await waitFor(() => expect(worktrees.list).toHaveBeenCalled())
        fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
        await userEvent.click(await screen.findByRole('tab', { name: 'Chats' }))
        expect(await screen.findByText('Copies without a chat')).toBeVisible()
        expect(screen.getByText(/deletes files Git ignores in it: secrets\.env\./)).toBeVisible()
        await userEvent.click(screen.getByRole('button', { name: 'Remove saya/fix-1a2b' }))
        expect(worktrees.removeClean).toHaveBeenCalledWith(COPY)
    })
})
