// The whole app over a real engine: `SAYA_BIN=/path/to/saya npx vitest run firstrun.live`.
// A throwaway home and a model on the loopback interface; no key is stored and none is read
// from this computer.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { afterEach, beforeAll, afterAll, describe, expect, it, vi } from 'vitest'
import { engineEnv } from '../../../../packages/acp-client/test/support/engine-env'
import type { EngineEvent, EnginePort } from '@/shared/tauri-transport/engine-port'
import { App } from './App'
import { createEngine } from './connect'

// The app's own host, with the native parts faked: it hands the app's `restart` to the shell.
const native = vi.hoisted(() => ({ host: {} as Record<string, unknown> }))
vi.mock('./app-host', () => ({
    createAppHost: (restart: () => void) => ({
        ...native.host,
        engine: {
            info: async () => ({ path: 'saya', args: ['acp'] }),
            diagnostics: async () => ({ running: true, generation: 1, stderr: [], lastExit: null }),
            restart,
        },
    }),
}))

const bin = process.env.SAYA_BIN
const WAIT = { timeout: 30_000 }
const GOOD_KEY = 'fake-key-the-local-model-accepts'
const REPLY = 'The local model answered.'

/** Starts the engine as the desktop shell does, one process per `start`. */
class ProcessPort implements EnginePort {
    starts = 0
    private child: ChildProcess | undefined
    private handlers = new Set<(event: EngineEvent) => void>()

    constructor(
        private readonly cwd: string,
        private readonly env: Record<string, string>
    ) {}

    async start(): Promise<number> {
        await this.stop()
        const generation = ++this.starts
        const child = spawn(bin as string, ['acp'], { cwd: this.cwd, env: this.env })
        this.child = child
        child.stderr.resume()
        createInterface({ input: child.stdout }).on('line', line => {
            for (const handler of this.handlers) handler({ type: 'line', generation, line })
        })
        return generation
    }

    async send(line: string): Promise<void> {
        this.child?.stdin?.write(`${line}\n`)
    }

    async stop(): Promise<void> {
        const child = this.child
        this.child = undefined
        if (!child || child.exitCode !== null) return
        const gone = new Promise(resolve => child.once('exit', resolve))
        child.kill()
        await gone
    }

    async diagnostics() {
        return { running: !!this.child, generation: this.starts, stderr: [], last_exit: null }
    }

    async listen(handler: (event: EngineEvent) => void) {
        this.handlers.add(handler)
        return () => void this.handlers.delete(handler)
    }
}

/** A models list and one streamed reply; any other key is refused. */
function fakeModel(asked: string[]): Server {
    return createServer((request, response) => {
        asked.push(`${request.method} ${request.url}`)
        const sent = request.headers.authorization
        if (sent && sent !== `Bearer ${GOOD_KEY}`)
            return void response.writeHead(401).end('{"error":{"message":"bad key"}}')
        if (request.method === 'GET') {
            response.writeHead(200, { 'content-type': 'application/json' })
            return void response.end('{"object":"list","data":[{"id":"local-model"}]}')
        }
        request.resume()
        request.on('end', () => {
            const part = (delta: object, finish: string | null) =>
                `data: ${JSON.stringify({
                    id: 'x',
                    object: 'chat.completion.chunk',
                    choices: [{ index: 0, delta, finish_reason: finish }],
                })}\n\n`
            response.writeHead(200, { 'content-type': 'text/event-stream' })
            response.end(
                part({ role: 'assistant', content: REPLY }, null) +
                    part({}, 'stop') +
                    'data: [DONE]\n\n'
            )
        })
    })
}

describe.skipIf(!bin)('live engine: first run in the app (needs SAYA_BIN)', () => {
    const asked: string[] = []
    const server = fakeModel(asked)
    let url = ''
    let root = ''
    let port: ProcessPort

    beforeAll(async () => {
        await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
        url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`
    })
    afterAll(() => {
        server.closeAllConnections()
        server.close()
    })
    afterEach(async () => {
        await port?.stop()
        rmSync(root, { recursive: true, force: true })
    })

    function open(extra: Record<string, string> = {}) {
        root = realpathSync.native(mkdtempSync(join(tmpdir(), 'saya-app-firstrun-')))
        const [home, config, workspace] = ['home', 'config', 'workspace'].map(name => {
            mkdirSync(join(root, name))
            return join(root, name)
        }) as [string, string, string]
        port = new ProcessPort(workspace, {
            ...engineEnv(home, root),
            SAYA_CONFIG_HOME: config,
            ...extra,
        })
        const chats = join(root, 'chats')
        const own = join(chats, '2026-01-02-0a1b2c3d')
        const host = (native.host = {
            openExternal: vi.fn(),
            chatFolders: {
                root: async () => chats,
                create: async () => {
                    mkdirSync(own, { recursive: true })
                    return own
                },
                // True would mean the chat's files are gone.
                open: async () => false,
                save: async () => null,
                remove: async () => 'deleted' as const,
            },
            pickWorkspace: vi.fn(async () => workspace),
            // Never reached: these providers need no typed key.
            providerKeys: { store: vi.fn(), remove: vi.fn() },
        })
        render(<App engine={createEngine(port)} />)
        return { host, user: userEvent.setup() }
    }

    async function connectCompatible(user: ReturnType<typeof userEvent.setup>, address: string) {
        await user.click(await screen.findByRole('button', { name: /OpenAI-compatible/ }, WAIT))
        await user.type(screen.getByLabelText('Base URL'), address)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
    }

    it('sets up, restarts the engine, and answers a message', async () => {
        const { host, user } = open()
        await connectCompatible(user, url)
        await user.click(await screen.findByRole('button', { name: /local-model/ }, WAIT))
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await user.click(await screen.findByRole('button', { name: 'Save' }, WAIT))
        await user.click(await screen.findByRole('button', { name: 'Start a chat' }, WAIT))
        expect(port.starts).toBe(2)

        // The start screen, with the cursor already in the message box: nothing to click first.
        expect(
            await screen.findByRole('heading', { name: 'What should we work on?' }, WAIT)
        ).toBeInTheDocument()
        expect(document.querySelector('.saya-start-choices .saya-logo')).not.toBeNull()
        const box = screen.getByRole('combobox', { name: 'Message' })
        await waitFor(() => expect(box).toHaveFocus(), WAIT)
        await user.keyboard('Hello{Enter}')
        expect(await screen.findByText(REPLY, {}, WAIT)).toBeInTheDocument()
        expect(asked).toContain('POST /v1/chat/completions')
        expect(host.providerKeys.store).not.toHaveBeenCalled()
    }, 90_000)

    it('adds a provider from Settings, restarts on "Start a chat" and answers', async () => {
        const { user } = open()
        await user.click(await screen.findByRole('button', { name: 'Skip for now' }, WAIT))
        await screen.findByRole('heading', { name: 'What should we work on?' }, WAIT)
        await user.click(screen.getByRole('button', { name: 'Saya menu' }))
        await user.click(await screen.findByRole('menuitem', { name: /Settings/ }))
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }, WAIT))
        await user.click(dialog.getByRole('tab', { name: 'Providers' }))
        await user.click(await dialog.findByRole('button', { name: 'Add a provider' }, WAIT))
        await user.click(await dialog.findByRole('button', { name: /OpenAI-compatible/ }, WAIT))
        await user.type(dialog.getByLabelText('Base URL'), url)
        await user.click(dialog.getByRole('button', { name: 'Continue' }))
        await user.click(await dialog.findByRole('button', { name: /local-model/ }, WAIT))
        await user.click(dialog.getByRole('button', { name: 'Continue' }))
        await user.click(await dialog.findByRole('button', { name: 'Save' }, WAIT))
        const start = await dialog.findByRole('button', { name: 'Start a chat' }, WAIT)
        expect(port.starts).toBe(1)
        await user.click(start)
        await waitFor(() => expect(port.starts).toBe(2), WAIT)
        const box = await screen.findByRole('combobox', { name: 'Message' }, WAIT)
        await waitFor(() => expect(box).toBeEnabled(), WAIT)
        await user.type(box, 'Hello{Enter}')
        expect(await screen.findByText(REPLY, {}, WAIT)).toBeInTheDocument()
    }, 90_000)

    it('says a refused key was not accepted', async () => {
        const { user } = open({ MISTRAL_API_KEY: 'fake-wrong-key' })
        await user.click(await screen.findByRole('button', { name: /Mistral/ }, WAIT))
        await user.click(await screen.findByRole('button', { name: 'Advanced settings' }))
        await user.type(screen.getByLabelText('Base URL'), url)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        const said = await screen.findByRole('alert', {}, WAIT)
        expect(said).toHaveTextContent(/not accepted/i)
        expect(said).toHaveTextContent('Error 401')
    }, 90_000)

    it('says an address cannot be reached', async () => {
        const { user } = open()
        await connectCompatible(user, 'http://127.0.0.1:1/v1')
        const said = await screen.findByRole('alert', {}, WAIT)
        expect(said).toHaveTextContent(/reach/i)
    }, 90_000)
})
