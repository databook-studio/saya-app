import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { providerEngine } from '../../test/provider-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const FACTS = {
    ollama: { live: true, models: [{ id: 'llama3', contextWindow: 128000, source: 'live' }] },
    anthropic: {
        live: false,
        models: [
            { id: 'claude-x', images: true, source: 'catalogue' },
            { id: 'claude-y', source: 'catalogue' },
        ],
    },
}

async function mount(saved: unknown = {}) {
    const setup = providerEngine()
    setup.engine.on('_saya/setup/models', p => FACTS[p.provider as keyof typeof FACTS])
    const settings = { load: vi.fn(async () => saved), save: vi.fn(async () => undefined) }
    const host: ChatHost = { openExternal: vi.fn(), settings }
    render(<ChatShell client={setup.client} workspace="/work/notes" host={host} />)
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().engine.state).toBe('ready'))
    await act(() => store.newSession())
    return { ...setup, store, settings }
}

const open = async () => {
    await userEvent.click(await screen.findByRole('button', { name: /^Model:/ }))
    return screen.findByRole('listbox', { name: 'Models' })
}
const configCalls = (e: Awaited<ReturnType<typeof mount>>) =>
    e.engine.received
        .filter(f => f.method === 'session/set_config_option')
        .map(f => f.params as { configId: string; value: string })
        .map(c => [c.configId, c.value])

describe('ChatShell: the model picker', () => {
    it('lists each usable provider with facts, and a model of another provider switches the provider first', async () => {
        const e = await mount()
        const list = await open()
        expect(
            within(list)
                .getAllByRole('group')
                .map(g => g.getAttribute('aria-label'))
        ).toEqual(['Ollama', 'Anthropic'])
        expect(await screen.findByText('Vision')).toBeInTheDocument()
        expect(
            e.engine.received.find(f => f.method === '_saya/setup/models')?.params
        ).toMatchObject({ provider: 'ollama' })
        await userEvent.click(screen.getByRole('option', { name: /claude-y/ }))
        await waitFor(() =>
            expect(configCalls(e)).toEqual([
                ['provider', 'anthropic'],
                ['model', 'claude-y'],
            ])
        )
        expect(await screen.findByRole('button', { name: 'Model: claude-y' })).toBeInTheDocument()
    })

    it('keeps stars and hidden models in the app settings, not in the engine', async () => {
        const e = await mount()
        await open()
        await userEvent.click(await screen.findByRole('button', { name: 'Favourite claude-x' }))
        await userEvent.click(screen.getByRole('button', { name: 'Hide claude-y' }))
        await waitFor(() =>
            expect(e.settings.save).toHaveBeenLastCalledWith(
                expect.objectContaining({
                    favouriteModels: ['anthropic/claude-x'],
                    hiddenModels: ['anthropic/claude-y'],
                })
            )
        )
        expect(screen.queryByRole('option', { name: /claude-y/ })).toBeNull()
        expect(e.engine.count('session/set_config_option')).toBe(0)
        expect(JSON.stringify(e.engine.received)).not.toContain('favourite')
    })

    it('shows saved stars the next time the app starts', async () => {
        await mount({ favouriteModels: ['anthropic/claude-y'] })
        await open()
        await screen.findByRole('option', { name: /claude-y/ })
        expect(screen.getByRole('button', { name: 'Favourite claude-y' })).toHaveAttribute(
            'aria-pressed',
            'true'
        )
    })

    it('says to wait while a turn runs, and the other provider cannot be chosen', async () => {
        const e = await mount()
        e.engine.on('session/prompt', () => SILENT)
        void e.store.send('hello')
        await waitFor(() => expect(e.store.active()?.turn.status).not.toBe('idle'))
        await open()
        expect(screen.getByText('Wait for the turn to finish')).toBeInTheDocument()
        expect(await screen.findByRole('option', { name: /claude-y/ })).toHaveAttribute(
            'aria-disabled',
            'true'
        )
    })
})
