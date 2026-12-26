import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { FakeEnginePort } from '@/test/fake-engine-port'
import { App } from './App'
import { createEngine } from './connect'

const host = (over = {}) => ({ openExternal: vi.fn(), ...over })

function setup(port = new FakeEnginePort(), h = host()) {
    const view = render(<App engine={createEngine(port)} host={h} />)
    return { port, host: h, ...view }
}

const composer = () => screen.findByRole('textbox', { name: 'Message' })

/** The real chat, with a folder chosen and the engine connected. */
async function chatReady() {
    await userEvent.click(await screen.findByRole('button', { name: 'Choose folder' }))
    const box = await composer()
    await waitFor(() => expect(box).toBeEnabled())
    return { box }
}

const methodsOf = (port: FakeEnginePort) =>
    port.sent.map(line => (JSON.parse(line) as { method: string }).method)

describe('App shell', () => {
    it('starts the engine at launch with no folder, and opens on a clean start screen', async () => {
        const { port } = setup(
            undefined,
            host({ pickWorkspace: vi.fn().mockResolvedValue('/work/notes') })
        )
        expect(await screen.findByRole('button', { name: 'Choose folder' })).toBeInTheDocument()
        expect(port.started).toBe(1)
        // Launching records nothing: no session exists until the first send.
        expect(methodsOf(port)).toEqual(['initialize', 'session/list'])
    })

    it('opens the session on the first send, in the folder chosen', async () => {
        const { port } = setup(
            undefined,
            host({ pickWorkspace: vi.fn().mockResolvedValue('/work/notes') })
        )
        const { box } = await chatReady()
        expect(screen.getByRole('button', { name: 'Folder: notes' })).toBeInTheDocument()
        await userEvent.type(box, 'hello{Enter}')
        await waitFor(() => expect(methodsOf(port)).toContain('session/prompt'))
        const methods = methodsOf(port)
        expect(methods.filter(m => m === 'session/new')).toHaveLength(1)
        expect(methods.indexOf('session/new')).toBeLessThan(methods.indexOf('session/prompt'))
        const frame = port.sent.find(l => l.includes('"session/new"')) ?? '{}'
        expect((JSON.parse(frame).params as { cwd: string }).cwd).toBe('/work/notes')
    })

    it('advertises questions and spending notices, and not insertText: it has no editor', async () => {
        const { port } = setup()
        await screen.findByRole('heading', { name: /choose a folder to start/i })
        const init = JSON.parse(port.sent[0] ?? '{}') as { params: { clientCapabilities: object } }
        expect(init.params.clientCapabilities).toEqual({
            _meta: { saya: { askUser: true, spending: true } },
        })
    })

    it('survives React StrictMode: one engine, one initialize', async () => {
        const port = new FakeEnginePort()
        render(
            <StrictMode>
                <App engine={createEngine(port)} host={host()} />
            </StrictMode>
        )
        await screen.findByRole('heading', { name: /choose a folder to start/i })
        expect(port.started).toBe(1)
        expect(methodsOf(port).filter(m => m === 'initialize')).toHaveLength(1)
    })

    it('says so clearly when the engine speaks a protocol version the app does not support', async () => {
        const port = new FakeEnginePort()
        port.protocolVersion = 99
        setup(port)
        expect(await screen.findByRole('heading', { name: /not supported/i })).toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent(/protocol 99/)
        expect(screen.queryByRole('button', { name: /restart/i })).not.toBeInTheDocument()
        expect(port.stopped).toBe(1)
    })

    it('shows the start failure and the redacted engine output, then restarts on request', async () => {
        const port = new FakeEnginePort()
        port.startError = new Error('could not start the engine: no such file')
        port.stderr = ['OPENAI_API_KEY is not set']
        setup(port)
        expect(await screen.findByRole('heading', { name: /could not start/i })).toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent('no such file')
        expect(screen.getByText('OPENAI_API_KEY is not set')).toBeInTheDocument()

        port.startError = undefined
        await userEvent.click(screen.getByRole('button', { name: /restart the engine/i }))
        expect(
            await screen.findByRole('heading', { name: /choose a folder to start/i })
        ).toBeInTheDocument()
    })

    it('reports an engine that exits while starting, with its exit code', async () => {
        const port = new FakeEnginePort()
        port.send = async () => port.emitExit(1)
        setup(port)
        expect(await screen.findByRole('heading', { name: /did not answer/i })).toBeInTheDocument()
        expect(screen.getByRole('alert')).toHaveTextContent('code 1')
    })

    it('offers a restart when the engine dies after the chat is open, and does not restart by itself', async () => {
        const { port } = setup()
        await screen.findByRole('heading', { name: /choose a folder to start/i })
        port.emitExit(137)
        expect(
            await screen.findByRole('heading', { name: /stopped working for a moment/i })
        ).toBeInTheDocument()
        expect(port.started).toBe(1)
        expect(screen.getByRole('alert')).toHaveTextContent('Your chats are saved.')
        await userEvent.click(screen.getByRole('button', { name: 'Start again' }))
        await screen.findByRole('heading', { name: /choose a folder to start/i })
        expect(port.started).toBe(2)
    })

    it('shows the engine error from session/new instead of hiding it', async () => {
        const port = new FakeEnginePort()
        port.newSessionError = {
            code: -32000,
            message: 'No API key is configured. Run saya setup.',
        }
        setup(port, host({ pickWorkspace: vi.fn().mockResolvedValue('/work/notes') }))
        const { box } = await chatReady()
        await userEvent.type(box, 'hello{Enter}')
        expect(await screen.findByRole('alert')).toHaveTextContent('No API key is configured')
    })

    it('stops the engine when the app unmounts', async () => {
        const { port, unmount } = setup()
        await screen.findByRole('heading', { name: /choose a folder to start/i })
        unmount()
        await waitFor(() => expect(port.stopped).toBe(1))
    })
})
