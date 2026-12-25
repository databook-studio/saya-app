import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const advertising = {
    ...INIT,
    agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya: { setup: {} } } },
}

async function mount(configured: boolean) {
    const setup = fakeSetup()
    setup.engine.on('initialize', () => advertising)
    const status = { configured, keySource: 'none', problems: [] }
    setup.engine.on('_saya/setup/status', () => status)
    setup.engine.on('_saya/setup/providers', () => ({ providers: [] }))
    const host: ChatHost = {
        openExternal: vi.fn(),
        engine: {
            info: async () => ({ path: '/x/saya', args: ['acp'] }),
            diagnostics: async () => ({ running: true, generation: 1, stderr: [], lastExit: null }),
            restart: vi.fn(),
        },
        providerKeys: { store: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
    }
    render(<ChatShell client={setup.client} workspace="/work" host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return setup
}

const box = () => screen.getByRole('combobox', { name: 'Message' })

describe('nothing set up', () => {
    it('says so before sending, keeps the draft and offers to set up a provider', async () => {
        const { engine } = await mount(false)
        expect(await screen.findByText(/No model provider is set up yet/)).toBeInTheDocument()
        await userEvent.type(box(), 'hello{Enter}')
        expect(box()).toHaveValue('hello')
        expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
        expect(engine.count('session/prompt')).toBe(0)
        await userEvent.click(screen.getByRole('button', { name: 'Set up a provider' }))
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        expect(dialog.getByRole('tab', { name: 'Providers' })).toHaveAttribute(
            'aria-selected',
            'true'
        )
    })

    it('says nothing when a provider is set up', async () => {
        await mount(true)
        await userEvent.type(box(), 'hello')
        expect(screen.queryByText(/No model provider/)).toBeNull()
        expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
    })
})
