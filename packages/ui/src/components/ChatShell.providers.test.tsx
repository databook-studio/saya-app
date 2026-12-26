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

const UNSET = { configured: false, keySource: 'none', problems: [] }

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

    const card = (dialog: ReturnType<typeof within>) =>
        dialog.findByRole('button', { name: /Alpha AI/ })

    it('lists the provider in use with its model and where its key is, and its page the host', async () => {
        const { dialog } = await mount()
        await open(dialog)
        const provider = await card(dialog)
        expect(provider).toHaveTextContent('In use')
        expect(provider).toHaveTextContent('a-1')
        expect(provider).toHaveTextContent('Key kept in Keychain')
        await userEvent.click(provider)
        expect(dialog.getByText(/api\.alpha\.example/)).toBeInTheDocument()
    })

    it('shows the problems the engine reports', async () => {
        const { dialog } = await mount({
            status: { ...STATUS, configured: false, keySource: 'none', problems: ['no key found'] },
        })
        await open(dialog)
        expect(await dialog.findByText('No key found')).toBeInTheDocument()
        expect(await card(dialog)).toHaveTextContent('Key missing')
        expect(dialog.queryByRole('button', { name: 'Remove provider' })).toBeNull()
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
        const provider = await card(dialog)
        expect(provider).toHaveTextContent('Key from a file')
        await userEvent.click(provider)
        expect(dialog.queryByRole('button', { name: 'Remove key' })).toBeNull()
        expect(dialog.queryByRole('button', { name: 'Remove provider' })).toBeNull()
        expect(dialog.getByRole('button', { name: 'Test' })).toBeEnabled()
    })

    it('says a check is already running when the engine refuses a second test', async () => {
        const { dialog, engine } = await mount()
        engine.on('_saya/setup/probe', () => {
            throw { code: -32001, message: 'probe running' }
        })
        await open(dialog)
        await userEvent.click(await card(dialog))
        await userEvent.click(dialog.getByRole('button', { name: 'Test' }))
        expect(await dialog.findByText(/A check is already running/)).toBeInTheDocument()
    })

    it('opens a provider in the same panel and returns the focus to its card', async () => {
        const { dialog } = await mount()
        await open(dialog)
        await userEvent.click(await card(dialog))
        expect(await dialog.findByLabelText('Model')).toHaveValue('a-1')
        expect(dialog.getByRole('heading', { name: 'Alpha AI' })).toHaveFocus()
        await userEvent.click(dialog.getByRole('button', { name: 'Back to Providers' }))
        await waitFor(() => expect(dialog.getByRole('button', { name: /Alpha AI/ })).toHaveFocus())
    })

    it('tests the connection and says what the engine answered', async () => {
        const { dialog } = await mount()
        await open(dialog)
        await userEvent.click(await card(dialog))
        await userEvent.click(dialog.getByRole('button', { name: 'Test' }))
        expect(await dialog.findByText('Alpha AI answered.')).toBeInTheDocument()
        await userEvent.click(dialog.getByRole('button', { name: 'Back to Providers' }))
        expect(await card(dialog)).toHaveTextContent('Working')
    })

    it('adding a provider runs the three steps and restarts once its success page is left', async () => {
        const { dialog, providerKeys, restart, engine } = await mount({ status: UNSET })
        await open(dialog)
        await userEvent.click(await dialog.findByRole('button', { name: 'Add a provider' }))
        await userEvent.click(await card(dialog))
        await userEvent.type(await dialog.findByLabelText('API key'), FAKE_KEY)
        await userEvent.click(dialog.getByRole('button', { name: 'Continue' }))
        await dialog.findByRole('heading', { name: 'Pick a model' })
        await userEvent.click(dialog.getByRole('button', { name: 'Continue' }))
        await dialog.findByRole('button', { name: 'Show the exact change' })
        await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
        expect(await dialog.findByRole('heading', { name: 'Alpha AI is ready' })).toHaveFocus()
        expect(restart).not.toHaveBeenCalled()
        await userEvent.click(dialog.getByRole('button', { name: 'Start a chat' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
        expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull()
        expect(providerKeys.store).toHaveBeenCalledWith('alpha', FAKE_KEY)
        expect(engine.count('_saya/setup/apply')).toBe(1)
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })

    it('does not restart under the next provider being added from the success page', async () => {
        const { dialog, restart } = await mount({ status: UNSET })
        await open(dialog)
        await userEvent.click(await dialog.findByRole('button', { name: 'Add a provider' }))
        await userEvent.click(await card(dialog))
        await userEvent.type(await dialog.findByLabelText('API key'), FAKE_KEY)
        await userEvent.click(dialog.getByRole('button', { name: 'Continue' }))
        await dialog.findByRole('heading', { name: 'Pick a model' })
        await userEvent.click(dialog.getByRole('button', { name: 'Continue' }))
        await userEvent.click(await dialog.findByRole('button', { name: 'Save' }))
        await userEvent.click(await dialog.findByRole('button', { name: 'Add another provider' }))
        expect(await dialog.findByRole('heading', { name: 'Add a provider' })).toBeInTheDocument()
        expect(restart).not.toHaveBeenCalled()
        await userEvent.click(dialog.getByRole('button', { name: 'Close settings' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
    })

    it('restarts after a save also when Settings is closed from the success page', async () => {
        const { dialog, restart } = await mount({ status: UNSET })
        await open(dialog)
        await userEvent.click(await dialog.findByRole('button', { name: 'Add a provider' }))
        await userEvent.click(await card(dialog))
        await userEvent.type(await dialog.findByLabelText('API key'), FAKE_KEY)
        await userEvent.click(dialog.getByRole('button', { name: 'Continue' }))
        await dialog.findByRole('heading', { name: 'Pick a model' })
        await userEvent.click(dialog.getByRole('button', { name: 'Continue' }))
        await userEvent.click(await dialog.findByRole('button', { name: 'Save' }))
        await dialog.findByRole('button', { name: 'Start a chat' })
        await userEvent.click(dialog.getByRole('button', { name: 'Close settings' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
    })
})
