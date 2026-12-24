import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SessionDetails } from '@saya/acp-client'
import { SettingsDialog } from './SettingsDialog'
import type { ChatPages } from './chat-pages'
import { DEFAULT_SETTINGS } from './settings-store'

const DETAILS: SessionDetails = {
    instructionFiles: [],
    skills: [],
    context: null,
    memory: {
        enabled: true,
        mode: 'assisted',
        items: [
            { id: 'pp-1', text: 'Prefer tabs.' },
            { id: 'pp-2', text: 'Run tests first.' },
        ],
    },
    mcpServers: [
        { name: 'docs', status: 'connected', tools: 3 },
        { name: 'old', status: 'failed', tools: 0, error: 'could not start the server' },
        { name: 'quiet', status: 'disabled', tools: 0 },
    ],
}

const base = (over: Partial<ChatPages> = {}): ChatPages => ({
    sessionId: 's1',
    folder: 'notes',
    details: DETAILS,
    ...over,
})

function open(pages: ChatPages) {
    render(
        <SettingsDialog
            settings={DEFAULT_SETTINGS}
            onChange={vi.fn()}
            choices={{ modes: [], model: undefined }}
            shortcuts={[]}
            engine={{ state: 'ready', name: 'Saya', version: '1' }}
            engineHost={undefined}
            canNotify={false}
            canKeepAwake={false}
            pages={pages}
            onClose={vi.fn()}
        />
    )
}
const go = (name: string) => userEvent.click(screen.getByRole('tab', { name }))
const confirm = async (title: string) => {
    const box = await screen.findByRole('alertdialog', { name: title })
    return within(box)
}

describe('Settings pages: which tabs exist', () => {
    it('shows only the pages the engine offers, between Chats and Shortcuts', () => {
        open(base())
        expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual([
            'General',
            'Chats',
            'Shortcuts',
            'Engine',
            'About',
        ])
    })

    it('adds MCP servers, Permissions and Memory when offered', () => {
        open(
            base({
                mcp: { setEnabled: vi.fn() },
                grants: { list: vi.fn(), remove: vi.fn() },
                memory: { forget: vi.fn() },
            })
        )
        expect(screen.getAllByRole('tab').map(t => t.textContent)).toEqual([
            'General',
            'Chats',
            'MCP servers',
            'Permissions',
            'Memory',
            'Shortcuts',
            'Engine',
            'About',
        ])
    })
})

describe('Settings pages: MCP servers', () => {
    const mcp = () => ({ setEnabled: vi.fn(async () => undefined) })

    it('lists each server with its status, tool count and error line, and says it is per chat', async () => {
        open(base({ mcp: mcp() }))
        await go('MCP servers')
        expect(screen.getByText(/this chat only/i)).toBeInTheDocument()
        const docs = screen.getByRole('listitem', { name: 'docs' })
        expect(within(docs).getByText('Connected')).toBeInTheDocument()
        expect(within(docs).getByText('3 tools')).toBeInTheDocument()
        const old = screen.getByRole('listitem', { name: 'old' })
        expect(within(old).getByText('Failed')).toBeInTheDocument()
        expect(within(old).getByText('could not start the server')).toBeInTheDocument()
        expect(
            within(screen.getByRole('listitem', { name: 'quiet' })).getByText('Disabled')
        ).toBeInTheDocument()
    })

    it('switches a server off for this chat', async () => {
        const api = mcp()
        open(base({ mcp: api }))
        await go('MCP servers')
        const toggle = screen.getByRole('switch', { name: 'Use docs in this chat' })
        expect(toggle).toBeChecked()
        expect(screen.getByRole('switch', { name: 'Use quiet in this chat' })).not.toBeChecked()
        await userEvent.click(toggle)
        expect(api.setEnabled).toHaveBeenCalledWith('docs', false)
    })

    it('shows a refused switch as words', async () => {
        const api = { setEnabled: vi.fn(async () => Promise.reject(new Error('not a server'))) }
        open(base({ mcp: api }))
        await go('MCP servers')
        await userEvent.click(screen.getByRole('switch', { name: 'Use docs in this chat' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('not a server')
    })

    it('says when none is configured, and when no chat is open', async () => {
        open(base({ mcp: mcp(), details: { ...DETAILS, mcpServers: [] } }))
        await go('MCP servers')
        expect(screen.getByText('No MCP servers are configured.')).toBeInTheDocument()
    })

    it('asks for a chat when none is open', async () => {
        open(base({ mcp: mcp(), sessionId: undefined, details: undefined }))
        await go('MCP servers')
        expect(screen.getByText(/Open a chat/)).toBeInTheDocument()
    })
})

describe('Settings pages: Permissions', () => {
    const GRANTS = {
        grants: [
            { id: 'session:shell:mkdir', scope: 'session' as const, rule: 'shell:mkdir', calls: 2 },
            {
                id: 'folder:cargo test',
                scope: 'folder' as const,
                rule: 'cargo test',
                savedAt: '2026-12-04T10:00:00Z',
            },
        ],
    }
    const api = (removal = { removed: true, effective: 'now' }) => ({
        list: vi.fn(async () => GRANTS),
        remove: vi.fn(async () => removal),
    })

    it('groups what is allowed by this chat and by the folder', async () => {
        open(base({ grants: api() }))
        await go('Permissions')
        const chat = await screen.findByRole('list', { name: 'Allowed in this chat' })
        expect(within(chat).getByText('shell:mkdir')).toBeInTheDocument()
        const folder = screen.getByRole('list', { name: 'Always allowed in notes' })
        expect(within(folder).getByText('cargo test')).toBeInTheDocument()
    })

    it('removes nothing until the user confirms in the app', async () => {
        const grants = api()
        open(base({ grants }))
        await go('Permissions')
        await userEvent.click(await screen.findByRole('button', { name: 'Remove shell:mkdir' }))
        const box = await confirm('Remove this permission?')
        expect(grants.remove).not.toHaveBeenCalled()
        await userEvent.click(box.getByRole('button', { name: 'Cancel' }))
        expect(grants.remove).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Remove shell:mkdir' }))
        await userEvent.click(
            (await confirm('Remove this permission?')).getByRole('button', { name: 'Remove' })
        )
        expect(grants.remove).toHaveBeenCalledWith('session:shell:mkdir')
        await waitFor(() => expect(grants.list).toHaveBeenCalledTimes(2))
    })

    it('says a removed folder rule applies to new chats, not the ones running', async () => {
        const grants = api({ removed: true, effective: 'next sessions' })
        open(base({ grants }))
        await go('Permissions')
        await userEvent.click(await screen.findByRole('button', { name: 'Remove cargo test' }))
        await userEvent.click(
            (await confirm('Remove this permission?')).getByRole('button', { name: 'Remove' })
        )
        expect(await screen.findByRole('status')).toHaveTextContent(/new chats/i)
    })

    it('lists nothing and says so when no rule exists', async () => {
        const grants = { list: vi.fn(async () => ({ grants: [] })), remove: vi.fn() }
        open(base({ grants }))
        await go('Permissions')
        expect(await screen.findByText(/Nothing is allowed without asking/)).toBeInTheDocument()
    })

    it('shows the engine’s diagnostics when a saved rule was refused', async () => {
        const grants = {
            list: vi.fn(async () => ({ grants: [], diagnostics: ['rule too broad'] })),
            remove: vi.fn(),
        }
        open(base({ grants }))
        await go('Permissions')
        expect(await screen.findByText('rule too broad')).toBeInTheDocument()
    })
})

describe('Settings pages: Memory', () => {
    it('lists what is remembered for the folder', async () => {
        open(base({ memory: { forget: vi.fn() } }))
        await go('Memory')
        const list = screen.getByRole('list', { name: 'Remembered preferences' })
        expect(
            within(list)
                .getAllByRole('listitem')
                .map(li => li.textContent)
        ).toEqual([
            expect.stringContaining('Prefer tabs.'),
            expect.stringContaining('Run tests first.'),
        ])
    })

    it('forgets only after an in-app confirm', async () => {
        const memory = { forget: vi.fn(async () => undefined) }
        open(base({ memory }))
        await go('Memory')
        await userEvent.click(screen.getByRole('button', { name: 'Forget Prefer tabs.' }))
        const box = await confirm('Forget this preference?')
        expect(memory.forget).not.toHaveBeenCalled()
        await userEvent.click(box.getByRole('button', { name: 'Cancel' }))
        expect(memory.forget).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Forget Prefer tabs.' }))
        await userEvent.click(
            (await confirm('Forget this preference?')).getByRole('button', { name: 'Forget' })
        )
        expect(memory.forget).toHaveBeenCalledWith('pp-1')
    })

    it('says when nothing is remembered', async () => {
        open(
            base({
                memory: { forget: vi.fn() },
                details: { ...DETAILS, memory: { enabled: true, mode: 'assisted', items: [] } },
            })
        )
        await go('Memory')
        expect(screen.getByText('Nothing is remembered for this folder yet.')).toBeInTheDocument()
    })
})
