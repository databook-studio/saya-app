import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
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
                sessionDetails: {
                    maxInstructionFiles: 64,
                    maxSkills: 256,
                    maxDescriptionChars: 200,
                },
                mcp: { maxServers: 32, maxErrorChars: 200 },
                grants: { maxGrants: 192 },
            },
        },
    },
}

async function mount() {
    const setup = fakeSetup()
    const { engine } = setup
    let docsOn = true
    let items = [{ id: 'pp-1', text: 'Prefer tabs.' }]
    let grants = [{ id: 'session:shell:mkdir', scope: 'session', rule: 'shell:mkdir', calls: 1 }]
    engine.on('initialize', () => advertising)
    engine.on('_saya/sessionDetails', () => ({
        instructionFiles: [],
        skills: [],
        context: null,
        memory: { enabled: true, mode: 'assisted', items },
        mcpServers: [
            { name: 'docs', status: docsOn ? 'connected' : 'disabled', tools: docsOn ? 3 : 0 },
        ],
    }))
    engine.on('_saya/mcp/setEnabled', p => {
        docsOn = p.enabled === true
        return { enabled: docsOn }
    })
    engine.on('_saya/grants/list', () => ({ grants }))
    engine.on('_saya/grants/remove', p => {
        grants = grants.filter(g => g.id !== p.id)
        return { removed: true, effective: 'now' }
    })
    engine.on('_saya/memory/forget', p => {
        items = items.filter(i => i.id !== p.id)
        return { forgotten: true }
    })
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    await act(async () => void (await storeFor(setup.client).newSession()))
    fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
    const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
    return { ...setup, dialog }
}
const params = (engine: { received: Record<string, unknown>[] }, method: string) =>
    engine.received.filter(f => f.method === method).map(f => f.params)

describe('ChatShell: per-chat settings pages', () => {
    it('switches an MCP server for this chat only and shows what the engine says after', async () => {
        const { engine, dialog } = await mount()
        await userEvent.click(dialog.getByRole('tab', { name: 'MCP servers' }))
        const toggle = await dialog.findByRole('switch', { name: 'Use docs in this chat' })
        await waitFor(() => expect(toggle).toBeChecked())
        await userEvent.click(toggle)
        expect(params(engine, '_saya/mcp/setEnabled')).toEqual([
            { sessionId: 's1', name: 'docs', enabled: false },
        ])
        await waitFor(() => expect(dialog.getByText('Disabled')).toBeInTheDocument())
    })

    it('removes a permission only after the in-app confirm', async () => {
        const { engine, dialog } = await mount()
        await userEvent.click(dialog.getByRole('tab', { name: 'Permissions' }))
        await userEvent.click(await dialog.findByRole('button', { name: 'Remove shell:mkdir' }))
        expect(params(engine, '_saya/grants/remove')).toEqual([])
        const box = within(await screen.findByRole('alertdialog'))
        await userEvent.click(box.getByRole('button', { name: 'Remove' }))
        await waitFor(() =>
            expect(params(engine, '_saya/grants/remove')).toEqual([
                { sessionId: 's1', id: 'session:shell:mkdir' },
            ])
        )
        expect(await dialog.findByText(/Nothing is allowed without asking/)).toBeInTheDocument()
    })

    it('forgets a remembered preference after the confirm and lists what is left', async () => {
        const { engine, dialog } = await mount()
        await userEvent.click(dialog.getByRole('tab', { name: 'Memory' }))
        await userEvent.click(await dialog.findByRole('button', { name: 'Forget Prefer tabs.' }))
        await userEvent.click(
            within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Forget' })
        )
        await waitFor(() =>
            expect(params(engine, '_saya/memory/forget')).toEqual([{ sessionId: 's1', id: 'pp-1' }])
        )
        expect(
            await dialog.findByText('Nothing is remembered for this folder yet.')
        ).toBeInTheDocument()
    })
})
