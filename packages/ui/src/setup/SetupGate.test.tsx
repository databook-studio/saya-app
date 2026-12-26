import type { AcpClient } from '@saya/acp-client'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SetupGate } from './SetupGate'
import type { GatePhase, SetupApi } from './types'

const api = (status: Awaited<ReturnType<SetupApi['status']>> | Error): SetupApi => ({
    status: vi.fn(async () => {
        if (status instanceof Error) throw status
        return status
    }),
    providers: vi.fn(async () => [{ id: 'alpha', name: 'Alpha AI', needsBaseUrl: false }]),
    plan: vi.fn(async () => ({ planId: 'p', file: '/h/c.toml', created: false, changes: [] })),
    apply: vi.fn(async () => ({ written: [] })),
    probe: vi.fn(async () => ({ ok: true, message: 'Connected.' })),
})

const clientWith = (setup: SetupApi | undefined) =>
    ({
        capabilities: { saya: setup ? { setup: {} } : {} },
        saya: { setup },
    }) as unknown as AcpClient

function mount(setup: SetupApi | undefined, phase: GatePhase = 'auto', keys = true) {
    const onPhase = vi.fn()
    const onRestart = vi.fn()
    const view = render(
        <SetupGate
            client={clientWith(setup)}
            keys={keys ? { store: vi.fn(), remove: vi.fn() } : undefined}
            phase={phase}
            onPhase={onPhase}
            onRestart={onRestart}
        >
            <p>the chat</p>
        </SetupGate>
    )
    return { ...view, onPhase, onRestart }
}

const UNCONFIGURED = { configured: false, keySource: 'none' as const, problems: [] }

describe('SetupGate', () => {
    it('shows the chat when the engine does not offer setup, or the host cannot store keys', () => {
        const a = api(UNCONFIGURED)
        mount(undefined)
        expect(screen.getByText('the chat')).toBeInTheDocument()
        mount(a, 'auto', false)
        expect(screen.getAllByText('the chat')).toHaveLength(2)
        expect(a.status).not.toHaveBeenCalled()
    })

    it('shows the setup flow instead of the chat when nothing is configured', async () => {
        mount(api(UNCONFIGURED))
        expect(await screen.findByLabelText('Search providers')).toBeInTheDocument()
        expect(screen.queryByText('the chat')).toBeNull()
    })

    it('shows the problems when the engine is configured but not working', async () => {
        mount(api({ configured: true, keySource: 'keyring', problems: ['the key is missing'] }))
        expect(await screen.findByText('The key is missing')).toBeInTheDocument()
    })

    it('shows the chat when everything is configured, and when the status cannot be read', async () => {
        mount(api({ configured: true, keySource: 'env', problems: [] }))
        expect(await screen.findByText('the chat')).toBeInTheDocument()
        mount(api(new Error('nope')))
        await waitFor(() => expect(screen.getAllByText('the chat')).toHaveLength(2))
    })

    it('skip returns to the start screen and remembers it', async () => {
        const { onPhase } = mount(api(UNCONFIGURED))
        await userEvent.click(await screen.findByRole('button', { name: 'Skip for now' }))
        expect(onPhase).toHaveBeenCalledWith('dismissed')
    })

    it('goes straight to the connection test after the engine restarted', async () => {
        const a = api(UNCONFIGURED)
        const { onPhase } = mount(a, 'testing')
        await userEvent.click(await screen.findByRole('button', { name: 'Start a chat' }))
        expect(onPhase).toHaveBeenCalledWith('dismissed')
        expect(a.status).not.toHaveBeenCalled()
    })

    it('says in a sentence that the service answered, by the name it was given', async () => {
        render(
            <SetupGate
                client={clientWith(api(UNCONFIGURED))}
                keys={{ store: vi.fn(), remove: vi.fn() }}
                phase="testing"
                service={{ name: 'My machine' }}
                onPhase={vi.fn()}
                onRestart={vi.fn()}
            >
                <p>the chat</p>
            </SetupGate>
        )
        expect(await screen.findByText('My machine answered.')).toBeInTheDocument()
        expect(screen.queryByText('Connected.')).toBeNull()
    })

    it('shows nothing of setup once dismissed', () => {
        mount(api(UNCONFIGURED), 'dismissed')
        expect(screen.getByText('the chat')).toBeInTheDocument()
    })
})
