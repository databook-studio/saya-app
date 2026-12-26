import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CATALOGUE, MODELS } from '../../test/providers-fakes'
import { PROFILES, phaseEngine } from '../../test/phase-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import { modelField } from '../../test/model-field'

async function mount(phases = true) {
    const setup = phaseEngine(phases)
    const { engine } = setup
    engine.on('_saya/setup/status', () => ({
        configured: true,
        provider: 'openai',
        model: 'gpt-x',
        keySource: 'keyring',
        problems: [],
    }))
    engine.on('_saya/setup/providers', () => ({ providers: CATALOGUE }))
    engine.on('_saya/setup/models', () => MODELS)
    engine.on('_saya/setup/settings', () => ({ values: [] }))
    engine.on('_saya/setup/local', () => ({ runtimes: [] }))
    engine.on('_saya/setup/plan', () => ({
        planId: 'p1',
        file: '/h/config.toml',
        created: false,
        changes: [{ path: 'ai.roles.plan', after: 'fast' }],
    }))
    engine.on('_saya/setup/apply', () => ({ written: ['/h/config.toml'] }))
    const restart = vi.fn()
    const host = {
        openExternal: vi.fn(),
        engine: {
            info: async () => ({ path: '/x/saya', args: ['acp'] }),
            diagnostics: async () => ({ running: true, generation: 1, stderr: [], lastExit: null }),
            restart,
        },
        providerKeys: { store: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) },
    }
    render(<ChatShell client={setup.client} workspace="/work" host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
    const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
    return { ...setup, dialog, restart }
}

describe('Settings: Models', () => {
    it('adds a Models page right after Providers when the engine advertised phase models', async () => {
        const { dialog } = await mount()
        const tabs = dialog.getAllByRole('tab').map(t => t.textContent)
        expect(tabs.slice(tabs.indexOf('Providers'), tabs.indexOf('Providers') + 2)).toEqual([
            'Providers',
            'Models',
        ])
    })

    it('has no such page on an engine that did not advertise them', async () => {
        const { dialog } = await mount(false)
        expect(dialog.getByRole('tab', { name: 'Providers' })).toBeInTheDocument()
        expect(dialog.queryByRole('tab', { name: 'Models' })).toBeNull()
    })

    it('sets a role through the review, over the wire, and restarts the engine', async () => {
        const { dialog, engine, restart } = await mount()
        await userEvent.click(dialog.getByRole('tab', { name: 'Models' }))
        const roles = await dialog.findByRole('region', { name: 'Jobs' })
        await userEvent.selectOptions(within(roles).getByLabelText('Doing the work'), 'fast')
        await userEvent.click(dialog.getByRole('button', { name: 'Save' }))
        await userEvent.click(await dialog.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
        expect(engine.received.find(f => f.method === '_saya/setup/plan')?.params).toEqual({
            roles: { build: 'fast' },
        })
        expect(
            PROFILES.profiles.some(p => p.name === 'fast') &&
                engine.received.some(f => f.method === '_saya/setup/profiles')
        ).toBe(true)
    })

    it('takes a provider page choice into the new-profile form', async () => {
        const { dialog } = await mount()
        await userEvent.click(dialog.getByRole('tab', { name: 'Providers' }))
        await userEvent.click(await dialog.findByRole('button', { name: /^OpenAI(?!-)/ }))
        await userEvent.click(await dialog.findByRole('button', { name: /gpt-y/ }))
        await userEvent.click(dialog.getByRole('button', { name: 'Add to saved models…' }))
        expect(await dialog.findByLabelText('Name')).toBeInTheDocument()
        expect(dialog.getByRole('tab', { name: 'Models' })).toHaveAttribute('aria-selected', 'true')
        expect(dialog.getByLabelText('Provider')).toHaveValue('openai')
        expect(await modelField(dialog)).toHaveValue('gpt-y')
    })
})
