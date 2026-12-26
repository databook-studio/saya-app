import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FakeEnginePort } from '@/test/fake-engine-port'
import { App } from './App'
import { createEngine } from './connect'

const FAKE_KEY = 'fake-test-key-0000-not-real'

const UNCONFIGURED = { configured: false, keySource: 'none', problems: [] }

function setup(status: object | undefined, keys = true) {
    const port = new FakeEnginePort()
    if (status)
        port.setup = {
            status,
            providers: {
                providers: [
                    { id: 'alpha', name: 'Alpha AI', needsBaseUrl: false, defaultModel: 'a-1' },
                ],
            },
            plan: {
                planId: 'p1',
                file: '/h/config.toml',
                created: false,
                changes: [{ path: 'ai.model', after: 'x' }],
            },
            apply: { written: ['/h/config.toml'] },
            probe: { ok: true, message: 'Reached Alpha.' },
        }
    const providerKeys = {
        store: vi.fn(async () => undefined),
        remove: vi.fn(async () => undefined),
    }
    const host = { openExternal: vi.fn(), ...(keys ? { providerKeys } : {}) }
    render(<App engine={createEngine(port)} host={host} />)
    return { port, providerKeys }
}

const methodsOf = (port: FakeEnginePort) =>
    port.sent.map(line => (JSON.parse(line) as { method: string }).method)

describe('App: first-run setup', () => {
    it('shows the setup flow instead of the start screen when the engine is not configured', async () => {
        setup(UNCONFIGURED)
        expect(
            await screen.findByRole('heading', { name: 'Choose a provider' })
        ).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: /choose a folder to start/i })).toBeNull()
    })

    it('keeps the old start screen after Skip', async () => {
        setup(UNCONFIGURED)
        await userEvent.click(await screen.findByRole('button', { name: 'Skip for now' }))
        expect(
            await screen.findByRole('heading', { name: /choose a folder to start/i })
        ).toBeInTheDocument()
    })

    it('goes straight to the start screen when the engine is configured', async () => {
        setup({ configured: true, keySource: 'env', problems: [] })
        expect(
            await screen.findByRole('heading', { name: /choose a folder to start/i })
        ).toBeInTheDocument()
    })

    it('does not offer setup when the host cannot store keys or the engine does not advertise it', async () => {
        setup(UNCONFIGURED, false)
        expect(
            await screen.findByRole('heading', { name: /choose a folder to start/i })
        ).toBeInTheDocument()
        setup(undefined)
        await waitFor(() =>
            expect(
                screen.getAllByRole('heading', { name: /choose a folder to start/i })
            ).toHaveLength(2)
        )
    })

    it('saves, restarts the engine, tests the connection and then opens the app', async () => {
        const { port, providerKeys } = setup(UNCONFIGURED)
        await userEvent.click(await screen.findByRole('button', { name: /Alpha AI/ }))
        await userEvent.type(await screen.findByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('heading', { name: 'Pick a model' })
        await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await screen.findByRole('button', { name: 'Show the exact change' })
        await userEvent.click(screen.getByRole('button', { name: 'Save' }))
        expect(await screen.findByText('Alpha AI answered.')).toBeInTheDocument()
        expect(providerKeys.store).toHaveBeenCalledWith('alpha', FAKE_KEY)
        expect(port.started).toBe(2)
        const methods = methodsOf(port)
        expect(methods.indexOf('_saya/setup/apply')).toBeLessThan(methods.lastIndexOf('initialize'))
        expect(methods.indexOf('_saya/setup/probe')).toBeGreaterThan(
            methods.lastIndexOf('initialize')
        )
        expect(port.sent.join('\n')).not.toContain(FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Start a chat' }))
        await waitFor(() =>
            expect(
                screen.getByRole('heading', { name: /choose a folder to start/i })
            ).toBeInTheDocument()
        )
    })
})
