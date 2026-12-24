import { render, screen, waitFor, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { effortOption } from '../state/modes'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const select = (id: string, current: string, values: string[], category?: string) => ({
    id,
    name: id,
    type: 'select',
    currentValue: current,
    options: values.map(v => ({ value: v, name: v })),
    ...(category ? { category } : {}),
})

function engine() {
    const setup = fakeSetup()
    let level = 'adaptive'
    const options = () => [
        select('model', 'gpt-5', ['gpt-5']),
        select('effort', level, ['adaptive', 'low', 'medium', 'high'], 'thought_level'),
    ]
    setup.engine.on('session/new', () => ({
        sessionId: `s${setup.engine.count('session/new')}`,
        modes: {
            ...MODES,
            availableModes: [...MODES.availableModes, { id: 'plan', name: 'Plan' }],
        },
        configOptions: options(),
    }))
    setup.engine.on('session/set_config_option', p => {
        if (p.configId === 'effort') level = p.value as string
        return { configOptions: options() }
    })
    return setup
}

const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async () => undefined),
})

async function mount(host: Partial<ChatHost> = {}) {
    const setup = engine()
    const h: ChatHost = { openExternal: vi.fn(), ...host }
    render(<ChatShell client={setup.client} workspace="/work/notes" host={h} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return setup
}

const startChat = async () => {
    await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), '/help{Enter}')
}

describe('ChatShell: effort and plan mode', () => {
    it('shows the effort picker next to the model picker and sets the option', async () => {
        const setup = await mount()
        await startChat()
        const picker = await screen.findByRole('combobox', { name: 'Reasoning effort' })
        await userEvent.selectOptions(picker, 'high')
        await waitFor(() =>
            expect(
                setup.engine.received.some(
                    f =>
                        f.method === 'session/set_config_option' &&
                        (f.params as { configId: string; value: string }).configId === 'effort' &&
                        (f.params as { value: string }).value === 'high'
                )
            ).toBe(true)
        )
        await waitFor(() =>
            expect(screen.getByRole('combobox', { name: 'Reasoning effort' })).toHaveValue('high')
        )
    })

    it("offers the engine's plan mode in the mode picker", async () => {
        await mount()
        await startChat()
        const mode = await screen.findByRole('combobox', { name: 'Mode' })
        expect([...within(mode).getAllByRole('option')].map(o => o.textContent)).toContain('Plan')
    })

    it('saves a default effort in Settings and applies it to the next new chat', async () => {
        const settings = memory({})
        const setup = await mount({ settings })
        await startChat()
        await screen.findByRole('combobox', { name: 'Reasoning effort' })
        fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        await userEvent.click(screen.getByRole('tab', { name: 'Chats' }))
        await userEvent.selectOptions(
            dialog.getByRole('combobox', { name: 'Reasoning effort' }),
            'low'
        )
        await waitFor(() =>
            expect(settings.save).toHaveBeenLastCalledWith(
                expect.objectContaining({ defaultEffort: 'low' })
            )
        )
        await userEvent.keyboard('{Escape}')
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'notes' }))
        await startChat()
        await waitFor(() => {
            const view = storeFor(setup.client).active()
            expect(view && effortOption(view.configOptions)?.currentValue).toBe('low')
        })
    })
})
