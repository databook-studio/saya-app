import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, MODES } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

function engine(allowed: boolean) {
    const setup = fakeSetup()
    setup.engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya: { bypass: { allowed } } } },
    }))
    setup.engine.on('session/set_mode', () => ({}))
    setup.engine.on('session/new', () => ({
        sessionId: 's1',
        modes: {
            ...MODES,
            availableModes: [
                ...MODES.availableModes,
                { id: 'bypass', name: 'Bypass', _meta: { saya: { dangerous: true } } },
            ],
        },
        configOptions: [],
    }))
    return setup
}

async function mount(allowed = true) {
    const setup = engine(allowed)
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    await storeFor(setup.client).newSession()
    await screen.findByRole('combobox', { name: 'Mode' })
    return setup
}
const mode = () => screen.getByRole('combobox', { name: 'Mode' })
const sets = (s: ReturnType<typeof engine>) =>
    s.engine.received.filter(f => f.method === 'session/set_mode').map(f => f.params)
const choose = () => userEvent.selectOptions(mode(), 'Bypass permissions')

describe('Bypass permissions in a chat', () => {
    it('is not offered when the engine does not allow it', async () => {
        await mount(false)
        expect(within(mode()).queryByText('Bypass permissions')).toBeNull()
    })

    it('asks first, and sends nothing when the user cancels', async () => {
        const s = await mount()
        await choose()
        const box = await screen.findByRole('alertdialog', {
            name: 'Bypass permissions for this chat?',
        })
        expect(box).toHaveTextContent(
            'SAYA edits files and runs commands without asking you first.'
        )
        expect(sets(s)).toEqual([])
        await userEvent.click(within(box).getByRole('button', { name: 'Cancel' }))
        expect(sets(s)).toEqual([])
        expect(screen.queryByText(/Bypass permissions is on/)).toBeNull()
    })

    it('switches only on confirm, then warns above the composer and offers a way back', async () => {
        const s = await mount()
        await choose()
        const box = await screen.findByRole('alertdialog')
        await userEvent.click(within(box).getByRole('button', { name: 'Bypass permissions' }))
        await waitFor(() => expect(sets(s)).toEqual([{ sessionId: 's1', modeId: 'bypass' }]))
        expect(screen.getByText(/Bypass permissions is on: SAYA will not ask/)).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Switch to Ask' }))
        await waitFor(() => expect(sets(s).at(-1)).toEqual({ sessionId: 's1', modeId: 'ask' }))
        await waitFor(() => expect(screen.queryByText(/Bypass permissions is on/)).toBeNull())
    })
})
