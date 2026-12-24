import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PHASES, phaseEngine } from '../../test/phase-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

async function mount(advertise = true) {
    const setup = phaseEngine(advertise)
    setup.engine.on('_saya/session/setPhaseModel', p => ({
        ...PHASES,
        [p.phase as string]: {
            profile: p.profile,
            provider: 'openai',
            model: p.profile === 'fast' ? 'gpt-mini' : 'gpt-x',
            overridden: p.profile !== null,
        },
    }))
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().engine.state).toBe('ready'))
    await act(() => store.newSession())
    return { ...setup, store }
}

describe('ChatShell: the models of a chat', () => {
    it('shows the model once, on the button beside Send, and Plan and Build inside it', async () => {
        await mount()
        const model = await screen.findByRole('button', { name: /^Model:/ })
        expect(screen.queryByRole('button', { name: /^(Plan|Build) ·/ })).toBeNull()
        await userEvent.click(model)
        const section = await screen.findByRole('region', { name: 'This chat' })
        expect(within(section).getByRole('button', { name: 'Plan · claude-x' })).toBeInTheDocument()
        expect(within(section).getByRole('button', { name: 'Build · gpt-x' })).toHaveAttribute(
            'data-active',
            'true'
        )
    })

    it('shows no chips on an engine that did not advertise them', async () => {
        const { engine, store } = await mount(false)
        await act(() => store.loadPhases('s1'))
        await userEvent.click(await screen.findByRole('button', { name: /^Model:/ }))
        expect(screen.queryByRole('region', { name: 'This chat' })).toBeNull()
        expect(screen.queryByRole('button', { name: /^(Plan|Build) ·/ })).toBeNull()
        expect(engine.count('_saya/session/phaseModels')).toBe(0)
    })

    it('overrides a phase for this chat and shows the override', async () => {
        const { engine } = await mount()
        await userEvent.click(await screen.findByRole('button', { name: /^Model:/ }))
        await userEvent.click(await screen.findByRole('button', { name: 'Build · gpt-x' }))
        await userEvent.click(await screen.findByRole('option', { name: /fast/ }))
        await userEvent.click(await screen.findByRole('button', { name: /^Model:/ }))
        expect(await screen.findByRole('button', { name: /^Build · gpt-mini/ })).toBeInTheDocument()
        expect(
            engine.received.find(f => f.method === '_saya/session/setPhaseModel')?.params
        ).toEqual({ sessionId: 's1', phase: 'build', profile: 'fast' })
    })

    it('says in the transcript which model took over when the engine switches phase', async () => {
        const { engine } = await mount()
        await screen.findByRole('button', { name: /^Model:/ })
        act(() =>
            engine.update('s1', {
                sessionUpdate: 'session_info_update',
                _meta: {
                    saya: {
                        phaseModel: {
                            phase: 'plan',
                            profile: 'planner',
                            provider: 'anthropic',
                            model: 'claude-x',
                        },
                    },
                },
            })
        )
        expect(await screen.findByText('Planning with claude-x')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: /^Model:/ }))
        expect(await screen.findByRole('button', { name: 'Plan · claude-x' })).toHaveAttribute(
            'data-active',
            'true'
        )
    })
})
