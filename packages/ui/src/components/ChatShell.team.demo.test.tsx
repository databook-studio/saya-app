import { AcpClient, createMemoryPair } from '@saya/acp-client'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ScriptedAgent } from '../dev/scripted-agent'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

async function mount(team: 1 | 2) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, team })
    const client = new AcpClient({ transport: pair.client })
    render(<ChatShell client={client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(client).getSnapshot().engine.state).toBe('ready'))
    await act(async () => void (await storeFor(client).newSession()))
    void storeFor(client).send('Start a team of workers on the launch notes.')
    return client
}

describe('ChatShell with the scripted team', () => {
    it('labels the worker approval, then shows both workers and lets the person pause one', async () => {
        await mount(2)
        const dialog = await screen.findByRole('alertdialog')
        expect(within(dialog).getByText('From backend')).toBeInTheDocument()
        expect(
            screen.getByRole('button', { name: /^Team \(2\), 1 waiting for approval/ })
        ).toBeTruthy()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Allow once' }))
        await userEvent.click(await screen.findByRole('button', { name: /^Team \(2\)$/ }))
        const card = await screen.findByRole('listitem', { name: 'backend' })
        await waitFor(() => expect(within(card).getByText('notes/launch.md')).toBeInTheDocument())
        await userEvent.click(within(card).getByRole('button', { name: 'Pause backend' }))
        await waitFor(() => expect(within(card).getByText('Paused')).toBeInTheDocument())
        expect(within(card).getByRole('button', { name: 'Resume backend' })).toBeInTheDocument()
        expect(
            within(screen.getByRole('listitem', { name: 'docs' })).getByText('Done')
        ).toBeInTheDocument()
    })

    it('at version 1 shows the cards without a message box or controls', async () => {
        await mount(1)
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        await userEvent.click(await screen.findByRole('button', { name: /^Team \(2\)/ }))
        await screen.findByRole('listitem', { name: 'backend' })
        expect(screen.queryByRole('textbox', { name: /Message to/ })).toBeNull()
        expect(screen.queryByRole('button', { name: /^(Pause|Stop) / })).toBeNull()
    })
})
