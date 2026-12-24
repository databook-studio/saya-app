import { AcpClient, createMemoryPair } from '@saya/acp-client'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ScriptedAgent } from '../dev/scripted-agent'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

async function mount() {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, team: 2 })
    const client = new AcpClient({ transport: pair.client })
    render(<ChatShell client={client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(client).getSnapshot().engine.state).toBe('ready'))
    await act(async () => void (await storeFor(client).newSession()))
    void storeFor(client).send('Start a team of workers on the launch notes.')
    await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
    await userEvent.click(await screen.findByRole('button', { name: /^Team \(2\)$/ }))
    return await screen.findByRole('listitem', { name: 'backend' })
}

describe('ChatShell with the scripted team: messages, review and apply', () => {
    it('shows the team timeline with names and the unread count', async () => {
        await mount()
        const card = screen.getByRole('listitem', { name: 'docs' })
        await waitFor(() => expect(within(card).getByText('1 unread')).toBeInTheDocument())
        await userEvent.click(screen.getByRole('tab', { name: /^Messages/ }))
        const log = screen.getByRole('log', { name: 'Team messages' })
        expect(within(log).getByText('Lead → backend')).toBeInTheDocument()
        expect(within(log).getByText('backend → docs')).toBeInTheDocument()
        expect(within(log).getByText('docs → Lead')).toBeInTheDocument()
    })

    it('stops the writer, reviews its changes, and applies them after the approval card', async () => {
        const card = await mount()
        await waitFor(() => expect(within(card).getByText('notes/launch.md')).toBeInTheDocument())
        await userEvent.click(within(card).getByRole('button', { name: 'Stop backend' }))
        await userEvent.click(
            await within(card).findByRole('button', { name: 'Review changes from backend' })
        )
        const review = await within(card).findByRole('region', { name: 'Changes from backend' })
        expect(within(review).getByText('+Ship date: January 12')).toBeInTheDocument()
        await userEvent.click(
            within(review).getByRole('button', { name: 'Apply changes from backend' })
        )
        const dialog = await screen.findByRole('alertdialog')
        expect(within(dialog).getByText('From backend')).toBeInTheDocument()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Allow once' }))
        expect(await within(card).findByText('Applied 1 file')).toBeInTheDocument()
    })

    it('shows the sentence when the person declines the apply', async () => {
        const card = await mount()
        await waitFor(() => expect(within(card).getByText('notes/launch.md')).toBeInTheDocument())
        await userEvent.click(within(card).getByRole('button', { name: 'Stop backend' }))
        await userEvent.click(
            await within(card).findByRole('button', { name: 'Review changes from backend' })
        )
        await userEvent.click(
            await within(card).findByRole('button', { name: 'Apply changes from backend' })
        )
        const dialog = await screen.findByRole('alertdialog')
        await userEvent.click(within(dialog).getByRole('button', { name: 'Reject' }))
        expect(await within(card).findByRole('alert')).toHaveTextContent(/declined/)
    })
})
