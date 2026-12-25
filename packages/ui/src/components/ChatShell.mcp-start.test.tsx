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

async function mount(status: string) {
    const setup = fakeSetup()
    setup.engine.on('initialize', () => advertising)
    setup.engine.on('session/list', () => ({ sessions: [] }))
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    setup.engine.on('_saya/sessionDetails', () => ({
        workspaceRoot: '/work',
        instructionFiles: [],
        skills: [],
        mcpServers: [{ name: 'deadserver', status, tools: 0, error: 'closed its output' }],
    }))
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hi{Enter}')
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
})
