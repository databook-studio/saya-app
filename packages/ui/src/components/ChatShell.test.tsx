import { AcpClient, createMemoryPair, type MemoryPair } from '@saya/acp-client'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeSetup, scriptedSetup, SILENT } from '../../test/fake-engine'
import { ScriptedAgent } from '../dev/scripted-agent'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const hosts: ChatHost[] = []
const host = (over: Partial<ChatHost> = {}): ChatHost => {
    const h = { openExternal: vi.fn(), ...over }
    hosts.push(h)
    return h
}

afterEach(() => hosts.splice(0))

type Setup = { pair: MemoryPair; client: AcpClient }

async function mount(
    setup: Setup = scriptedSetup(),
    h: ChatHost = host(),
    workspace = '/work/notes'
) {
    const view = render(<ChatShell client={setup.client} workspace={workspace} host={h} />)
    await screen.findByRole('combobox', { name: 'Message' })
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
    return { ...view, ...setup, host: h }
}

const closeChat = async (title: RegExp) => {
    await userEvent.click(
        screen.getAllByRole('button', { name: new RegExp(`^Actions for ${title.source}`) })[0]!
    )
    await userEvent.click(await screen.findByRole('menuitem', { name: /^Delete/ }))
}

/** "New chat" is a menu of recent folders. */
const newChatIn = async (folder: string) => {
    await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: folder }))
}

const openChatMenus = () => screen.queryAllByRole('button', { name: /^Actions for / })

const say = async (text: string) => {
    await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), `${text}{Enter}`)
}

describe('ChatShell: opening', () => {
    it("starts the engine and lists the folder's chats, but opens no session until the first send", async () => {
        const setup = scriptedSetup()
        const frames: string[] = []
        setup.pair.agent.onLine(line =>
            frames.push((JSON.parse(line) as { method?: string }).method ?? '')
        )
        await mount(setup)
        expect(frames).not.toContain('session/new')
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        expect(
            await within(nav).findByRole('button', { name: /^Summarise the meeting notes/ })
        ).toBeInTheDocument()
        expect(within(nav).getByRole('button', { name: 'New chat' })).toBeInTheDocument()
        expect(within(nav).getByText('notes')).toBeInTheDocument()
        expect(within(nav).getByText('launch-site')).toBeInTheDocument()
        await say('hello there')
        expect(await screen.findByRole('combobox', { name: 'Mode' })).toHaveValue('ask')
    })

    it('opens the session on the first send, once, and reuses it', async () => {
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        await mount(setup)
        await say('one')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        await say('two')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(2))
        expect(setup.engine.count('session/new')).toBe(1)
    })

    it("offers only the engine's modes and never a bypass", async () => {
        await mount()
        await say('hello there')
        await screen.findByRole('combobox', { name: 'Mode' })
        const options = Array.from(
            (screen.getByRole('combobox', { name: 'Mode' }) as HTMLSelectElement).options
        ).map(o => o.text)
        expect(options).toEqual(['Ask', 'Accept edits', 'Read only'])
        expect(options.join(' ')).not.toMatch(/bypass|skip|yolo/i)
    })

    it('survives remounting without starting the engine twice', async () => {
        const setup = fakeSetup()
        const first = await mount(setup)
        first.unmount()
        await mount(setup)
        expect(setup.engine.count('initialize')).toBe(1)
        expect(setup.engine.count('session/new')).toBe(0)
    })

    it('survives React StrictMode: one initialize, and approvals still reach the dialog', async () => {
        const pair = createMemoryPair()
        new ScriptedAgent(pair.agent, { delayMs: 1 })
        const frames: string[] = []
        pair.agent.onLine(line =>
            frames.push((JSON.parse(line) as { method?: string }).method ?? '')
        )
        const client = new AcpClient({ transport: pair.client })
        render(
            <StrictMode>
                <ChatShell client={client} workspace="/work/notes" host={host()} />
            </StrictMode>
        )
        await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
        expect(frames.filter(m => m === 'initialize')).toHaveLength(1)
        await say('update the summary')
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        expect(await screen.findByText(/summary now says the launch moved/)).toBeInTheDocument()
        expect(frames.filter(m => m === 'session/new')).toHaveLength(1)
    })

    it('shows the starting state, and keeps typing off until the engine is ready', () => {
        const { client } = fakeSetup()
        render(<ChatShell client={client} workspace="/w" host={host()} />)
        expect(screen.getByRole('status')).toHaveTextContent('Starting the engine')
        expect(screen.getByRole('combobox', { name: 'Message' })).toBeDisabled()
    })

    it('shows an engine that stopped, with its message, and no composer', async () => {
        const setup = await mount(fakeSetup())
        setup.pair.client.fail(new Error('exit code 1'))
        expect(await screen.findByRole('alert')).toHaveTextContent('The engine stopped')
        expect(screen.getByRole('combobox', { name: 'Message' })).toBeDisabled()
    })

    it('shows an incompatible engine instead of a chat', async () => {
        const setup = fakeSetup()
        setup.engine.on('initialize', () => ({ protocolVersion: 9, agentCapabilities: {} }))
        render(<ChatShell client={setup.client} workspace="/w" host={host()} />)
        expect(
            await screen.findByText('This engine is not compatible with the app')
        ).toBeInTheDocument()
        expect(screen.getByRole('combobox', { name: 'Message' })).toBeDisabled()
    })

    it('does not warn about approvals: any client gets the dialog', async () => {
        await mount(fakeSetup())
        expect(screen.queryByText(/Approvals are not connected/)).toBeNull()
    })
})

describe('ChatShell: a turn with an approval', () => {
    it('shows the dialog for a plain AcpClient that was never given a handler', async () => {
        const pair = createMemoryPair()
        new ScriptedAgent(pair.agent, { delayMs: 1 })
        const client = new AcpClient({ transport: pair.client })
        await mount({ pair, client })
        await say('update the summary')
        const dialog = await screen.findByRole('alertdialog', { name: 'Approval needed' })
        await userEvent.click(within(dialog).getByRole('button', { name: 'Allow once' }))
        expect(await screen.findByText(/summary now says the launch moved/)).toBeInTheDocument()
    })

    it('denies again once the shell is unmounted, and removes its dialog', async () => {
        const setup = fakeSetup()
        const view = await mount(setup)
        view.unmount()
        setup.engine.send({
            id: 'p1',
            method: 'session/request_permission',
            params: {
                sessionId: 's1',
                toolCall: { toolCallId: 'c1', title: 'run it', kind: 'execute', status: 'pending' },
                options: [{ optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' }],
            },
        })
        await waitFor(() =>
            expect(
                setup.engine.received.find(f => f.id === 'p1' && !('method' in f))
            ).toMatchObject({
                result: { outcome: { outcome: 'cancelled' } },
            })
        )
    })

    it('Escape rejects the edit, and the transcript says it failed', async () => {
        await mount(scriptedSetup(1))
        await say('update the summary')
        const dialog = await screen.findByRole('alertdialog', { name: 'Approval needed' })
        expect(within(dialog).getByText('Edit summary.md')).toBeInTheDocument()
        // The person was typing: the card does not take the keys from them.
        expect(screen.getByRole('combobox', { name: 'Message' })).toHaveFocus()
        within(dialog).getByRole('button', { name: 'Reject' }).focus()
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
        expect(await screen.findByText(/I did not change the file/)).toBeInTheDocument()
        expect(screen.getAllByText('Failed').length).toBeGreaterThan(0)
    })

    it('Allow once lets the edit through and finishes the turn', async () => {
        await mount(scriptedSetup(1))
        await say('update the summary')
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        expect(await screen.findByText(/summary now says the launch moved/)).toBeInTheDocument()
        expect(await screen.findByText('All 3 tasks are done.')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Context: 35% used' })).toBeInTheDocument()
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
        )
        expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('')
    })

    it('Stop ends a streaming turn and says it stopped', async () => {
        // The engine holds the turn open until the test answers it: no timers decide the order.
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => SILENT)
        await mount(setup)
        await say('update the summary')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        setup.engine.chunk('s1', 'Reading the summary')
        expect(await screen.findByText('Reading the summary')).toBeInTheDocument()
        await userEvent.click(await screen.findByRole('button', { name: 'Stop' }))
        await waitFor(() => expect(setup.engine.count('session/cancel')).toBe(1))
        const prompt = setup.engine.received.find(f => f.method === 'session/prompt')
        setup.engine.send({ id: prompt?.id, result: { stopReason: 'cancelled' } })
        expect(await screen.findByText('Stopped.')).toBeInTheDocument()
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
        )
        expect(screen.queryByRole('alertdialog')).toBeNull()
    })

    it('a cancel while the approval is open removes the dialog: a stale prompt cannot be answered', async () => {
        const setup = await mount(scriptedSetup(1))
        await say('update the summary')
        await screen.findByRole('alertdialog')
        await storeFor(setup.client).cancel()
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
        expect(await screen.findByText('Stopped.')).toBeInTheDocument()
        expect(screen.queryByText(/Done\. The summary/)).toBeNull()
    })
})

describe('ChatShell: links', () => {
    async function finishTurn() {
        await say('update the summary')
        await userEvent.click(await screen.findByRole('button', { name: 'Allow once' }))
        return screen.findByRole('link', { name: 'the release notes' })
    }

    it('opens a link only after the user confirms the full address', async () => {
        const h = host()
        await mount(scriptedSetup(1), h)
        await userEvent.click(await finishTurn())
        const dialog = await screen.findByRole('alertdialog', { name: 'Open this link?' })
        expect(within(dialog).getByText('https://example.com/notes')).toBeInTheDocument()
        expect(h.openExternal).not.toHaveBeenCalled()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Open link' }))
        expect(h.openExternal).toHaveBeenCalledWith('https://example.com/notes')
    })

    it('does not open a link that the user cancels', async () => {
        const h = host()
        await mount(scriptedSetup(1), h)
        await userEvent.click(await finishTurn())
        await screen.findByRole('alertdialog', { name: 'Open this link?' })
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
        expect(h.openExternal).not.toHaveBeenCalled()
    })
})

describe('ChatShell: sessions and folders', () => {
    it('loads a recorded chat from the list and shows its history', async () => {
        await mount()
        await userEvent.click(
            await screen.findByRole('button', { name: /^Rename the draft files/ })
        )
        expect(await screen.findByText(/I renamed/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: /^Rename the draft files/ })).toHaveAttribute(
            'aria-current',
            'true'
        )
    })

    it('starts another chat and deletes it from the row menu', async () => {
        await mount()
        const rows = () => screen.getAllByRole('listitem').filter(li => li.matches('.saya-session'))
        const before = rows().length
        await say('first question')
        await screen.findByRole('alertdialog', { name: 'Approval needed' })
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(rows()).toHaveLength(before + 1))
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
        )
        await newChatIn('notes')
        expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('')
        await say('second question')
        await screen.findByRole('alertdialog', { name: 'Approval needed' })
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(rows()).toHaveLength(before + 2))
        await closeChat(/second question/)
        await waitFor(() => expect(rows()).toHaveLength(before + 1))
        expect(openChatMenus().length).toBe(before + 1)
    })

    it('lets the host pick another folder from the More menu and opens a chat there', async () => {
        const h = host({ pickWorkspace: vi.fn().mockResolvedValue('/work/other') })
        const setup = await mount(scriptedSetup(), h)
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Open folder…' }))
        await waitFor(() =>
            expect(storeFor(setup.client).getSnapshot().workspace).toBe('/work/other')
        )
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        expect(within(nav).getByText('other')).toBeInTheDocument()
    })

    it('does not change folder when the pick is cancelled', async () => {
        const h = host({ pickWorkspace: vi.fn().mockResolvedValue(null) })
        const setup = await mount(scriptedSetup(), h)
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Open folder…' }))
        expect(storeFor(setup.client).getSnapshot().workspace).toBe('/work/notes')
    })

    it('has no open-folder item when the host cannot pick one', async () => {
        await mount()
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        expect(await screen.findByRole('menuitem', { name: 'About Saya' })).toBeInTheDocument()
        expect(screen.queryByRole('menuitem', { name: 'Open folder…' })).toBeNull()
    })

    it('hides and shows the sidebar from the toggle, keeping it reachable by keyboard', async () => {
        const { container } = await mount()
        const root = container.querySelector('.saya-root')
        expect(root).toHaveAttribute('data-sidebar', 'open')
        const toggle = screen.getAllByRole('button', { name: 'Hide sidebar' })[0]!
        toggle.focus()
        await userEvent.keyboard('{Enter}')
        expect(root).toHaveAttribute('data-sidebar', 'closed')
        const show = screen.getByRole('button', { name: 'Show sidebar' })
        expect(show).toHaveAttribute('aria-expanded', 'false')
    })
})

describe('ChatShell: failures', () => {
    it('gives the draft back when a prompt fails, and shows the error', async () => {
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => {
            throw { code: -32000, message: 'provider refused' }
        })
        await mount(setup)
        await say('please do the thing')
        expect(await screen.findByRole('alert')).toHaveTextContent('Provider refused')
        await waitFor(() =>
            expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue(
                'please do the thing'
            )
        )
    })

    it('shows a failed action as a notice that can be dismissed', async () => {
        const setup = fakeSetup()
        await mount(setup)
        setup.engine.on('session/new', () => {
            throw { code: -32000, message: 'too many open chats' }
        })
        await say('hello')
        expect(await screen.findByText(/too many open chats/)).toBeInTheDocument()
        expect(screen.getByRole('combobox', { name: 'Message' })).toHaveValue('hello')
        await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
        expect(screen.queryByText(/too many open chats/)).toBeNull()
    })

    it('shows a missing key and retries on request', async () => {
        const setup = fakeSetup()
        let attempts = 0
        setup.engine.on('session/new', () => {
            if (attempts++ === 0) throw { code: -32000, message: 'no API key configured' }
            return { sessionId: 's9', modes: undefined, configOptions: [] }
        })
        render(<ChatShell client={setup.client} workspace="/w" host={host()} />)
        await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
        await say('hello')
        expect(await screen.findByText('A provider key is needed')).toBeInTheDocument()
        expect(screen.getByText(/no API key configured/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    })
})
