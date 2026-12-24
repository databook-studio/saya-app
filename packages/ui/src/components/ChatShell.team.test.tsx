import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const advertising = (team?: object) => ({
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: { saya: { childSessions: { maxChildren: 64 }, ...(team ? { team } : {}) } },
    },
})

async function mount(team?: object) {
    const setup = fakeSetup()
    setup.engine.on('initialize', () => advertising(team))
    setup.engine.on('_saya/team/list', () => ({ workers: [] }))
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    await act(async () => void (await storeFor(setup.client).newSession()))
    return setup
}

const announce = (engine: ReturnType<typeof fakeSetup>['engine'], status = 'running') =>
    engine.send({
        method: '_saya/childSession',
        params: {
            sessionId: 's1',
            parentSessionId: 's1',
            childSessionId: 'c1',
            title: 'backend',
            status,
            background: true,
            profile: 'fast',
            provider: 'openai',
            model: 'gpt-x-mini',
        },
    })

describe('ChatShell: the team', () => {
    it('shows "Team (1)" once the chat has a worker, and opens the panel', async () => {
        const { engine } = await mount({ version: 1, maxBackground: 3 })
        expect(screen.queryByRole('button', { name: /^Team/ })).toBeNull()
        announce(engine)
        await userEvent.click(await screen.findByRole('button', { name: /^Team \(1\)/ }))
        const region = screen.getByRole('region', { name: 'Team' })
        expect(within(region).getByText('openai/gpt-x-mini')).toBeInTheDocument()
    })

    it('shows no team UI when the engine does not advertise one', async () => {
        const setup = await mount()
        announce(setup.engine)
        await waitFor(() =>
            expect(storeFor(setup.client).getSnapshot().children['c1']).toBeDefined()
        )
        expect(screen.queryByRole('button', { name: /^Team/ })).toBeNull()
    })

    it('asks the person about a worker action in the lead chat, labelled with the worker', async () => {
        const { engine } = await mount({ version: 1, maxBackground: 3 })
        announce(engine)
        await screen.findByRole('button', { name: /^Team/ })
        engine.send({
            id: 'perm-1',
            method: 'session/request_permission',
            params: {
                sessionId: 's1',
                toolCall: { toolCallId: 't1', title: 'Edit a.ts', kind: 'edit' },
                options: [
                    { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
                    { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
                ],
                _meta: { saya: { worker: { id: 'c1', label: 'backend' } } },
            },
        })
        const dialog = await screen.findByRole('alertdialog')
        expect(within(dialog).getByText('From backend')).toBeInTheDocument()
    })
})
