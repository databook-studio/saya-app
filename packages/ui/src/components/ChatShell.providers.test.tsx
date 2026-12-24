import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const FAKE_KEY = 'fake-test-key-0000-not-real'

const advertising = {
    ...INIT,
    agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya: { setup: {} } } },
}

const STATUS = {
    configured: true,
    provider: 'alpha',
    model: 'a-1',
    endpointHost: 'api.alpha.example',
    keySource: 'keyring',
    keyName: 'alpha',
    problems: [],
}

async function mount(options: { advertise?: boolean; keys?: boolean; status?: object } = {}) {
    const { advertise = true, keys = true, status = STATUS } = options
    const setup = fakeSetup()
    if (advertise) setup.engine.on('initialize', () => advertising)
    setup.engine.on('_saya/setup/status', () => status)
    setup.engine.on('_saya/setup/providers', () => ({
        providers: [{ id: 'alpha', name: 'Alpha AI', needsBaseUrl: false, defaultModel: 'a-1' }],
    }))
    setup.engine.on('_saya/setup/plan', () => ({
        planId: 'p1',
        file: '/h/config.toml',
        created: false,
        changes: [{ path: 'ai.model', after: 'a-1' }],
    }))
    setup.engine.on('_saya/setup/apply', () => ({ written: ['/h/config.toml'] }))
    setup.engine.on('_saya/setup/probe', () => ({ ok: true, message: 'Reached Alpha.' }))
    const providerKeys = {
        store: vi.fn(async () => undefined),
        remove: vi.fn(async () => undefined),
    }
    const restart = vi.fn()
    const host: ChatHost = {
        openExternal: vi.fn(),
        engine: {
            info: async () => ({ path: '/x/saya', args: ['acp'] }),
            diagnostics: async () => ({ running: true, generation: 1, stderr: [], lastExit: null }),
            restart,
        },
        ...(keys ? { providerKeys } : {}),
    }
    render(<ChatShell client={setup.client} workspace="/work" host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
    const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
    return { ...setup, dialog, providerKeys, restart }
}

const open = (dialog: ReturnType<typeof within>) =>
    userEvent.click(dialog.getByRole('tab', { name: 'Providers' }))

describe('Settings: Providers', () => {
    it('has no page when the engine does not offer setup or the host cannot store keys', async () => {
        const a = await mount({ advertise: false })
        expect(a.dialog.queryByRole('tab', { name: 'Providers' })).toBeNull()
    })

    it('has no page without a host key store', async () => {
        const a = await mount({ keys: false })
        expect(a.dialog.queryByRole('tab', { name: 'Providers' })).toBeNull()
    })

    it('shows the provider, model, endpoint host and where the key lives', async () => {
        const { dialog } = await mount()
        await open(dialog)
        expect(await dialog.findByText('alpha')).toBeInTheDocument()
        expect(dialog.getByText('a-1')).toBeInTheDocument()
        expect(dialog.getByText('api.alpha.example')).toBeInTheDocument()
        expect(dialog.getByText(/system key store/i)).toBeInTheDocument()
    })

    it('shows the problems the engine reports', async () => {
        const { dialog } = await mount({
            status: { ...STATUS, configured: false, keySource: 'none', problems: ['no key found'] },
        })
        await open(dialog)
        expect(await dialog.findByText('no key found')).toBeInTheDocument()
        expect(dialog.queryByRole('button', { name: 'Remove stored key' })).toBeNull()
    })

    it('handles a key from a file: no key name, no remove button', async () => {
        const { dialog } = await mount({
            status: {
                configured: true,
                provider: 'alpha',
                model: 'a-1',
                keySource: 'file',
                problems: [],
            },
        })
        await open(dialog)
        expect(await dialog.findByText('A file')).toBeInTheDocument()
        expect(dialog.queryByRole('button', { name: 'Remove stored key' })).toBeNull()
        expect(dialog.getByRole('button', { name: 'Test connection' })).toBeEnabled()
    })

    it('says a check is already running when the engine refuses a second test', async () => {
        const { dialog, engine } = await mount()
        engine.on('_saya/setup/probe', () => {
            throw { code: -32001, message: 'probe running' }
        })
        await open(dialog)
        await userEvent.click(await dialog.findByRole('button', { name: 'Test connection' }))
        expect(await dialog.findByText(/A check is already running/)).toBeInTheDocument()
    })

    it('lists the providers with their state, and opens one in the same panel', async () => {
        const { dialog } = await mount()
        await open(dialog)
        await userEvent.click(await dialog.findByRole('button', { name: /Alpha AI/ }))
        expect(await dialog.findByLabelText('Model')).toHaveValue('a-1')
        await userEvent.click(dialog.getByRole('button', { name: 'Back to list' }))
        expect(dialog.getByLabelText('Search providers')).toBeInTheDocument()
    })

    it('tests the connection and says what the engine answered', async () => {
        const { dialog } = await mount()
        await open(dialog)
        await userEvent.click(await dialog.findByRole('button', { name: 'Test connection' }))
        expect(await dialog.findByText('Reached Alpha.')).toBeInTheDocument()
    })

    it('choosing a provider runs the same flow: key, review, save, and restart', async () => {
        const { dialog, providerKeys, restart, engine } = await mount()
        await open(dialog)
        await userEvent.click(await dialog.findByRole('button', { name: /Alpha AI/ }))
        await userEvent.type(await dialog.findByLabelText('API key'), FAKE_KEY)
        await userEvent.click(dialog.getByRole('button', { name: 'Use this provider' }))
        await dialog.findByLabelText(/Changes to/)
        await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalled())
        expect(providerKeys.store).toHaveBeenCalledWith('alpha', FAKE_KEY)
        expect(engine.count('_saya/setup/apply')).toBe(1)
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })
})
