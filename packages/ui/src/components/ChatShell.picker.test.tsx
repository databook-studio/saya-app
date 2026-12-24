import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const choice = (value: string, extra: object = {}) => ({ value, name: value, ...extra })

function engine() {
    const setup = fakeSetup()
    let profile = 'deepseek-1214'
    const options = () => [
        {
            id: 'model',
            name: 'Model',
            type: 'select',
            currentValue: 'deepseek/v4.1-flash-1214',
            options: [
                choice('deepseek/v4.1-flash-1214'),
                choice('openai/gpt-4o-mini', {
                    _meta: { saya: { contextWindow: 128000, reasoning: true } },
                }),
            ],
        },
        {
            id: 'profile',
            name: 'Profile',
            category: 'model',
            type: 'select',
            currentValue: profile,
            options: [choice('deepseek-1214'), choice('fast')],
        },
    ]
    setup.engine.on('session/new', () => ({
        sessionId: 's1',
        modes: MODES,
        configOptions: options(),
    }))
    setup.engine.on('session/set_config_option', p => {
        if (p.configId === 'profile') profile = p.value as string
        return { configOptions: options() }
    })
    return setup
}

describe('ChatShell: the model button beside Send', () => {
    it('sits in the input row with the profile and short model, and sets a profile', async () => {
        const setup = engine()
        render(
            <ChatShell
                client={setup.client}
                workspace="/work/notes"
                host={{ openExternal: vi.fn() }}
            />
        )
        await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), '/help{Enter}')
        const button = await screen.findByRole('button', {
            name: 'Model: deepseek-1214 · v4.1-flash-1214',
        })
        expect(button.closest('.saya-composer-row')).not.toBeNull()
        expect(button.closest('.saya-footer')).toBeNull()
        await userEvent.click(button)
        await userEvent.click(await screen.findByRole('option', { name: /fast/ }))
        await waitFor(() =>
            expect(
                setup.engine.received.some(
                    f =>
                        f.method === 'session/set_config_option' &&
                        (f.params as { configId: string; value: string }).configId === 'profile' &&
                        (f.params as { value: string }).value === 'fast'
                )
            ).toBe(true)
        )
        await screen.findByRole('button', { name: 'Model: fast · v4.1-flash-1214' })
    })
})
