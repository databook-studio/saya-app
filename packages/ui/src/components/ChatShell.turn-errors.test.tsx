import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, MODES, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const box = () => screen.getByRole('combobox', { name: 'Message' })
const REJECTED = 'the provider rejected the API key — check the key set for this provider'
const SHOWN = 'The provider rejected the API key — check the key set for this provider'
const SETTINGS = 'Open provider settings'

const advertising = {
    ...INIT,
    agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya: { setup: {} } } },
}

/** A chat whose first prompt has failed with `reason`. */
async function failed(reason: string, options: { providerPage?: boolean } = {}) {
    const { providerPage = true } = options
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const setup = fakeSetup()
    if (providerPage) setup.engine.on('initialize', () => advertising)
    setup.engine.on('session/new', () => ({ sessionId: 's1', modes: MODES, configOptions: [] }))
    setup.engine.on('session/prompt', () => SILENT)
    setup.engine.on('_saya/setup/status', () => ({ configured: true, problems: [] }))
    setup.engine.on('_saya/setup/providers', () => ({ providers: [] }))
    const host: ChatHost = {
        openExternal: vi.fn(),
        engine: {
            info: async () => ({ path: '/x/saya', args: ['acp'] }),
            diagnostics: async () => ({ running: true, generation: 1, stderr: [], lastExit: null }),
            restart: vi.fn(),
        },
        providerKeys: { store: vi.fn(async () => {}), remove: vi.fn(async () => {}) },
    }
    render(<ChatShell client={setup.client} workspace="/w" host={host} />)
    await waitFor(() => expect(box()).toBeEnabled())
    await userEvent.type(box(), 'hello{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    await act(async () => {
        const frame = setup.engine.received.find(f => f.method === 'session/prompt')!
        setup.engine.send({
            id: frame.id,
            error: { code: -32603, message: REJECTED, data: { reason } },
        })
    })
    const alert = await screen.findByRole('alert')
    return { ...setup, alert, warn }
}

describe('a turn the provider refused', () => {
    it('leaves the app usable: no key screen, and the person can type and send again', async () => {
        const s = await failed('key_rejected')
        expect(storeFor(s.client).getSnapshot().engine.state).toBe('ready')
        expect(screen.queryByText('A provider key is needed')).toBeNull()
        expect(screen.getAllByRole('alert')).toHaveLength(1)
        expect(box()).toBeEnabled()
        await userEvent.type(box(), 'again{Enter}')
        await waitFor(() => expect(s.engine.count('session/prompt')).toBe(2))
        s.warn.mockRestore()
    })

    it('starts the sentence with a capital and keeps the diagnostics as sent', async () => {
        const s = await failed('key_rejected')
        expect(within(s.alert).getByText(SHOWN)).toBeInTheDocument()
        expect(s.warn.mock.calls.flat().join(' ')).toContain(REJECTED)
        s.warn.mockRestore()
    })

    it.each(['key_rejected', 'no_credit', 'model_unavailable', 'access_denied'])(
        '%s offers the provider settings beside Try again',
        async reason => {
            const s = await failed(reason)
            const card = within(s.alert)
            expect(card.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
            await userEvent.click(card.getByRole('button', { name: SETTINGS }))
            const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
            expect(dialog.getByRole('tab', { name: 'Providers' })).toHaveAttribute(
                'aria-selected',
                'true'
            )
            s.warn.mockRestore()
        }
    )

    it('offers only Try again when trying again can help', async () => {
        const s = await failed('rate_limited')
        expect(within(s.alert).getByRole('button', { name: 'Try again' })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: SETTINGS })).toBeNull()
        s.warn.mockRestore()
    })

    it('offers no settings button where there is no provider page', async () => {
        const s = await failed('key_rejected', { providerPage: false })
        expect(screen.queryByRole('button', { name: SETTINGS })).toBeNull()
        s.warn.mockRestore()
    })

    it('opens on General again from the usual Settings shortcut', async () => {
        const s = await failed('key_rejected')
        await userEvent.click(screen.getByRole('button', { name: SETTINGS }))
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
        fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        expect(dialog.getByRole('tab', { name: 'General' })).toHaveAttribute(
            'aria-selected',
            'true'
        )
        s.warn.mockRestore()
    })
})
