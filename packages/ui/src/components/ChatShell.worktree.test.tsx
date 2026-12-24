import type { AcpClient, MemoryPair } from '@saya/acp-client'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import type { WorktreeHost, WorktreeInfo } from '../state/worktrees'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

type Setup = { pair: MemoryPair; client: AcpClient }
const WT: WorktreeInfo = {
    path: '/data/worktrees/site/chat-1a2b',
    branch: 'saya/chat-1a2b',
    repo: '/w/site',
}

const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async () => undefined),
})

function worktrees(over: Partial<WorktreeHost> = {}, known: WorktreeInfo[] = []): WorktreeHost {
    return {
        create: vi.fn(async () => WT),
        list: vi.fn(async () => known),
        remove: vi.fn(async () => true),
        ...over,
    }
}

async function mount(setup: Setup, over: Partial<ChatHost>, workspace = '/w/site') {
    const host: ChatHost = {
        openExternal: vi.fn(),
        gitBranch: vi.fn(async () => 'main'),
        requestWorkspace: vi.fn(async () => true),
        ...over,
    }
    render(<ChatShell client={setup.client} workspace={workspace} host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return host
}

describe('ChatShell: a chat in a worktree', () => {
    it('the folder row starts an empty worktree chat and makes nothing until the first send', async () => {
        const setup = fakeSetup()
        const wt = worktrees()
        const host = await mount(setup, { worktrees: wt, memory: memory({ recent: ['/w/site'] }) })
        await userEvent.click(
            await screen.findByRole('button', { name: 'New chat in site in a worktree' })
        )
        await waitFor(() =>
            expect(storeFor(setup.client).getSnapshot().worktreeFor).toBe('/w/site')
        )
        expect(host.requestWorkspace).toHaveBeenCalledWith('/w/site')
        expect(wt.create).not.toHaveBeenCalled()
        expect(storeFor(setup.client).getSnapshot().activeId).toBeUndefined()
        expect(screen.getByText(/own worktree of site/)).toBeInTheDocument()
    })

    it('the first message names the worktree, then the chat opens and answers inside it', async () => {
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const wt = worktrees()
        await mount(setup, { worktrees: wt, memory: memory({ recent: ['/w/site'] }) })
        await userEvent.click(
            await screen.findByRole('button', { name: 'New chat in site in a worktree' })
        )
        await userEvent.type(
            await screen.findByRole('combobox', { name: 'Message' }),
            'Fix the login{Enter}'
        )
        await waitFor(() => expect(wt.create).toHaveBeenCalledWith('/w/site', 'Fix the login'))
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        expect(
            (setup.engine.received.find(f => f.method === 'session/new')?.params as { cwd: string })
                .cwd
        ).toBe(WT.path)
        expect(screen.queryByText(/own worktree of site/)).toBeNull()
    })

    it('does not offer worktrees outside a git repository', async () => {
        await mount(fakeSetup(), {
            worktrees: worktrees(),
            gitBranch: vi.fn(async () => null),
            memory: memory({ recent: ['/w/site'] }),
        })
        await screen.findByRole('button', { name: 'New chat in site' })
        expect(screen.queryByRole('button', { name: /in a worktree/ })).toBeNull()
    })

    it('says why when the host cannot make the worktree, and gives the message back', async () => {
        const setup = fakeSetup()
        await mount(setup, {
            worktrees: worktrees({
                create: () =>
                    Promise.reject({
                        kind: 'workspace',
                        message: 'make a first commit before using worktrees',
                    }),
            }),
            memory: memory({ recent: ['/w/site'] }),
        })
        await userEvent.click(
            await screen.findByRole('button', { name: 'New chat in site in a worktree' })
        )
        const box = await screen.findByRole('combobox', { name: 'Message' })
        await userEvent.type(box, 'hello{Enter}')
        expect(
            await screen.findByText('make a first commit before using worktrees')
        ).toBeInTheDocument()
        await waitFor(() => expect(box).toHaveValue('hello'))
        expect(setup.engine.count('session/new')).toBe(0)
        expect(storeFor(setup.client).getSnapshot().workspace).toBe('/w/site')
    })

    it('does not make a worktree when the user refuses access to the folder', async () => {
        const wt = worktrees()
        await mount(fakeSetup(), {
            worktrees: wt,
            requestWorkspace: vi.fn(async () => false),
            memory: memory({ recent: ['/w/site'] }),
        })
        await userEvent.click(
            await screen.findByRole('button', { name: 'New chat in site in a worktree' })
        )
        expect(await screen.findByText(/needs your permission/)).toBeInTheDocument()
        expect(wt.create).not.toHaveBeenCalled()
    })

    it('removing a worktree asks the host, then hides the chats that worked in it', async () => {
        const meta = memory()
        const setup = fakeSetup()
        setup.engine.on('session/close', () => ({}))
        setup.engine.on('session/list', () => ({
            sessions: [{ sessionId: 'w1', cwd: WT.path, title: 'isolated' }],
        }))
        const wt = worktrees({}, [WT])
        await mount(setup, { worktrees: wt, metadata: meta })
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        const row = await within(nav).findByRole('button', { name: /^isolated/ })
        expect(within(row).getByText('chat-1a2b')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for isolated' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /Remove worktree/ }))
        await waitFor(() => expect(wt.remove).toHaveBeenCalledWith(WT.path))
        await waitFor(() => expect(meta.save).toHaveBeenLastCalledWith({ w1: { archived: true } }))
    })

    it('keeps the chat when the user declines the host’s question', async () => {
        const meta = memory()
        const setup = fakeSetup()
        setup.engine.on('session/list', () => ({
            sessions: [{ sessionId: 'w1', cwd: WT.path, title: 'isolated' }],
        }))
        const wt = worktrees({ remove: vi.fn(async () => false) }, [WT])
        await mount(setup, { worktrees: wt, metadata: meta })
        await screen.findByRole('button', { name: /^isolated/ })
        await userEvent.click(screen.getByRole('button', { name: 'Actions for isolated' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /Remove worktree/ }))
        await waitFor(() => expect(wt.remove).toHaveBeenCalled())
        expect(meta.save).not.toHaveBeenCalledWith({ w1: { archived: true } })
        expect(screen.getByRole('button', { name: /^isolated/ })).toBeInTheDocument()
    })
})
