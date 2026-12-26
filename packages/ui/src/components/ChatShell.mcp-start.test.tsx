import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const advertising = {
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: {
            saya: {
                mcp: { maxServers: 32, maxErrorChars: 200 },
                sessionDetails: {
                    maxInstructionFiles: 64,
                    maxSkills: 256,
                    maxDescriptionChars: 200,
                },
            },
        },
    },
}

async function mount(status: string, more: object = {}) {
    const setup = fakeSetup()
    setup.engine.on('initialize', () => advertising)
    let prompted = false
    setup.engine.on('session/list', () => ({
        sessions: prompted ? [{ sessionId: 's1', cwd: '/work', title: 'hi' }] : [],
    }))
    setup.engine.on('session/close', () => ({}))
    setup.engine.on('session/load', () => ({ configOptions: [] }))
    setup.engine.on('session/prompt', () => {
        prompted = true
        return { stopReason: 'end_turn' }
    })
    setup.engine.on('_saya/sessionDetails', () => ({
        workspaceRoot: '/work',
        instructionFiles: [],
        skills: [],
        mcpServers: [{ name: 'deadserver', status, tools: 0, error: 'closed its output', ...more }],
    }))
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), 'hi{Enter}')
    await waitFor(() => expect(setup.engine.count('_saya/sessionDetails')).toBeGreaterThan(0))
    return setup
}

describe('an MCP server that did not start', () => {
    it('is said in the chat, with a link to its page', async () => {
        await mount('failed')
        const said = await screen.findByText(/The MCP server deadserver did not start/)
        await userEvent.click(
            within(said.closest('p')!).getByRole('button', { name: 'MCP servers' })
        )
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        expect(dialog.getByRole('tab', { name: 'MCP servers' })).toHaveAttribute(
            'aria-selected',
            'true'
        )
    })

    it('says nothing when all started', async () => {
        await mount('connected')
        expect(screen.queryByText(/did not start/)).toBeNull()
    })

    it('that waits for a sign-in says so, and leads to where that is done', async () => {
        const error = 'not signed in: run `saya mcp login deadserver`'
        const setup = await mount('failed', { needsSignIn: true, error })
        const said = await screen.findByText(/The MCP server deadserver needs you to sign in/)
        expect(screen.queryByText(/did not start/)).toBeNull()
        expect(document.body).not.toHaveTextContent('saya mcp login')
        const notice = within(said.closest('p')!)
        // Reopening starts the servers again: the chat is closed, then loaded.
        await userEvent.click(notice.getByRole('button', { name: 'Reopen this chat' }))
        await waitFor(() => expect(setup.engine.count('session/load')).toBe(1))
        expect(setup.engine.count('session/close')).toBe(1)
        await userEvent.click(await screen.findByRole('button', { name: 'Sign in' }))
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        expect(dialog.getByRole('tab', { name: 'MCP servers' })).toHaveAttribute(
            'aria-selected',
            'true'
        )
        expect(dialog.getByText('Needs sign-in')).toBeInTheDocument()
        expect(dialog.queryByText(/saya mcp login/)).toBeNull()
    })

    it('can be put away', async () => {
        await mount('failed', { needsSignIn: true })
        const said = await screen.findByText(/without its tools\. Sign in/)
        await userEvent.click(within(said.closest('p')!).getByRole('button', { name: 'Dismiss' }))
        expect(screen.queryByText(/needs you to sign in/)).toBeNull()
    })

    it('that lost its sign-in while it was connected says so too', async () => {
        await mount('connected', { needsSignIn: true, error: undefined })
        await screen.findByText(/deadserver needs you to sign in/)
    })
})
