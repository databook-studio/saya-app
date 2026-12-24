import type { AcpClient, MemoryPair } from '@saya/acp-client'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, scriptedSetup, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async () => undefined),
})

type Setup = { pair: MemoryPair; client: AcpClient }

function host(over: Partial<ChatHost> = {}): ChatHost {
    return { openExternal: vi.fn(), ...over }
}

async function mount(setup: Setup = scriptedSetup(), h: ChatHost = host(), workspace?: string) {
    const view = render(<ChatShell client={setup.client} workspace={workspace} host={h} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return { ...view, ...setup, host: h }
}

const say = (text: string) =>
    userEvent.type(screen.getByRole('combobox', { name: 'Message' }), `${text}{Enter}`)

describe('ChatShell: first launch without a folder', () => {
    it('shows a clean start with one action instead of a blocking picker, then starts in the folder chosen', async () => {
        const mem = memory()
        const pick = vi.fn().mockResolvedValue('/work/new-project')
        await mount(fakeSetup(), host({ pickWorkspace: pick, memory: mem }))
        expect(
            screen.getByRole('heading', { name: 'Choose a folder to start' })
        ).toBeInTheDocument()
        expect(screen.queryByRole('combobox', { name: 'Message' })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Choose folder' }))
        expect(await screen.findByRole('combobox', { name: 'Message' })).toBeInTheDocument()
        await waitFor(() =>
            expect(mem.save).toHaveBeenLastCalledWith({
                recent: ['/work/new-project'],
                lastSessionId: undefined,
            })
        )
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        expect(within(nav).getByText('new-project')).toBeInTheDocument()
    })

    it('opens the New chat menu from the shortcut', async () => {
        await mount(
            fakeSetup(),
            host({ pickWorkspace: vi.fn(), memory: memory({ recent: ['/w/a'] }) })
        )
        fireEvent.keyDown(window, { code: 'KeyN', metaKey: true })
        expect(await screen.findByRole('menuitem', { name: 'Choose folder…' })).toBeInTheDocument()
        expect(screen.getByRole('menuitem', { name: 'a' })).toBeInTheDocument()
    })
})

describe('ChatShell: restore', () => {
    it('brings back the last chat in view and the recent folders', async () => {
        const setup = scriptedSetup()
        const mem = memory({
            recent: ['/work/launch-site', '/work/notes'],
            lastSessionId: 'past-4',
        })
        await mount(setup, host({ memory: mem }))
        expect(
            await screen.findByRole('heading', { name: /Fix the pricing table/ })
        ).toBeInTheDocument()
        expect(storeFor(setup.client).getSnapshot().activeId).toBe('past-4')
    })

    it('opens an empty chat in the last folder when that chat is gone', async () => {
        const setup = scriptedSetup()
        const mem = memory({ recent: ['/work/notes'], lastSessionId: 'deleted-elsewhere' })
        await mount(setup, host({ memory: mem }))
        expect(await screen.findByRole('combobox', { name: 'Message' })).toBeInTheDocument()
        expect(storeFor(setup.client).getSnapshot().workspace).toBe('/work/notes')
    })

    it('does not override a folder the app was started with', async () => {
        const setup = scriptedSetup()
        await mount(setup, host({ memory: memory({ lastSessionId: 'past-4' }) }), '/work/notes')
        await screen.findByRole('combobox', { name: 'Message' })
        expect(storeFor(setup.client).getSnapshot().activeId).toBeUndefined()
    })
})

describe('ChatShell: local chat metadata', () => {
    it('renames a chat, shows the name in the sidebar and header, and saves it', async () => {
        const meta = memory()
        const setup = scriptedSetup()
        await mount(setup, host({ metadata: meta }), '/work/notes')
        await userEvent.click(
            await screen.findByRole('button', { name: /^Summarise the meeting notes/ })
        )
        await userEvent.click(
            screen.getByRole('button', { name: 'Actions for Summarise the meeting notes' })
        )
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Rename' }))
        const box = await screen.findByRole('textbox', { name: 'Chat name' })
        await userEvent.clear(box)
        await userEvent.type(box, 'Meeting digest{Enter}')
        expect(await screen.findByRole('heading', { name: 'Meeting digest' })).toBeInTheDocument()
        await waitFor(() =>
            expect(meta.save).toHaveBeenLastCalledWith({ 'past-2': { title: 'Meeting digest' } })
        )
    })

    it('deleting closes a live chat in the engine and archives it locally', async () => {
        const meta = memory()
        const setup = fakeSetup()
        setup.engine.on('session/close', () => ({}))
        setup.engine.on('session/list', () => ({
            sessions: [{ sessionId: 's1', cwd: '/w', title: 'hello' }],
        }))
        setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        await mount(setup, host({ metadata: meta }), '/w')
        await say('hello')
        await userEvent.click(await screen.findByRole('button', { name: /^Actions for hello/ }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /^Delete/ }))
        await waitFor(() => expect(setup.engine.count('session/close')).toBe(1))
        await waitFor(() =>
            expect(meta.save).toHaveBeenLastCalledWith({ s1: { archived: true, deleted: true } })
        )
        expect(screen.queryByRole('button', { name: /^hello/ })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Archived (1)' }))
        expect(screen.getByRole('button', { name: /^hello/ })).toBeInTheDocument()
    })
})

describe('ChatShell: searching chats', () => {
    it('finds a chat by what was said in it, from the always-visible search box', async () => {
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => {
            setup.engine.chunk('s1', 'The xylophone budget is ready.')
            return { stopReason: 'end_turn' }
        })
        await mount(setup, host(), '/w')
        await say('hello there')
        expect(await screen.findByText('The xylophone budget is ready.')).toBeInTheDocument()
        await waitFor(() => expect(setup.engine.count('session/list')).toBe(3))
        const box = screen.getByRole('searchbox', { name: 'Search chats' })
        await userEvent.type(box, 'xylophone')
        expect(screen.getByRole('button', { name: /^hello there/ })).toBeInTheDocument()
        await userEvent.clear(box)
        await userEvent.type(box, 'marimba')
        expect(screen.queryByRole('button', { name: /^hello there/ })).toBeNull()
        expect(screen.getByText('No chats match.')).toBeInTheDocument()
        // Typing searched the transcript held in memory: the engine was asked nothing more.
        expect(setup.engine.received.filter(f => f.method === 'session/list')).toHaveLength(3)
    })
})

describe('ChatShell: message actions', () => {
    async function answered() {
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => {
            setup.engine.chunk('s1', 'Here is the answer.')
            return { stopReason: 'end_turn' }
        })
        await mount(setup, host(), '/w')
        await say('draft the memo')
        expect(await screen.findByText('Here is the answer.')).toBeInTheDocument()
        await waitFor(() =>
            expect(screen.getByRole('button', { name: 'Send' })).toBeInTheDocument()
        )
        return setup
    }
    const promptTexts = (setup: Awaited<ReturnType<typeof answered>>) =>
        setup.engine.received
            .filter(f => f.method === 'session/prompt')
            .map(f => JSON.stringify((f.params as { prompt: unknown }).prompt))

    it('Retry resends the prompt before the last reply as a new turn', async () => {
        const setup = await answered()
        await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(2))
        const [first, second] = promptTexts(setup)
        expect(second).toBe(first)
    })

    it('Edit and resend puts your message in the composer; sending makes a new turn', async () => {
        const setup = await answered()
        await userEvent.click(screen.getByRole('button', { name: 'Edit and resend' }))
        const box = screen.getByRole('combobox', { name: 'Message' })
        expect(box).toHaveValue('draft the memo')
        expect(box).toHaveFocus()
        await userEvent.type(box, ' shorter{Enter}')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(2))
        expect(promptTexts(setup)[1]).toContain('draft the memo shorter')
        expect(setup.engine.count('session/new')).toBe(1)
    })
})

describe('ChatShell: export', () => {
    it('exports a chat as Markdown through the host, loading it first when it is not open', async () => {
        const exportText = vi.fn().mockResolvedValue(true)
        const setup = scriptedSetup()
        await mount(setup, host({ exportText }), '/work/notes')
        await userEvent.click(
            await screen.findByRole('button', { name: /^Actions for Update the launch summary/ })
        )
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Export as Markdown…' }))
        await waitFor(() => expect(exportText).toHaveBeenCalledTimes(1))
        const [name, markdown] = exportText.mock.calls[0]!
        expect(name).toBe('Update the launch summary.md')
        expect(markdown).toContain('# Update the launch summary')
        expect(markdown).toContain('## You')
        expect(markdown).toContain('Update the launch summary and tell me what changed.')
        expect(markdown).toContain('- Tool: ')
    })

    it('shows a notice when the host cannot save the file', async () => {
        const exportText = vi
            .fn()
            .mockRejectedValue({ kind: 'workspace', message: 'could not save the file' })
        await mount(scriptedSetup(), host({ exportText }), '/work/notes')
        await userEvent.click(
            await screen.findByRole('button', { name: /^Actions for Update the launch summary/ })
        )
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Export as Markdown…' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('could not save the file')
    })
})

describe('ChatShell: notifications and the badge', () => {
    it('tells the user about an approval in a chat out of view, once, naming the chat and the folder only', async () => {
        const notify = vi.fn()
        const setBadge = vi.fn()
        // The turn stays open until the test sends the approval, so leaving the chat always comes first.
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => SILENT)
        await mount(setup, host({ notify, setBadge }), '/work/notes')
        await say('update the summary secret-token-123')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'notes' }))
        setup.engine.send({
            id: 'perm-1',
            method: 'session/request_permission',
            params: {
                sessionId: 's1',
                toolCall: { toolCallId: 't1', title: 'Edit summary.md', kind: 'edit' },
                options: [{ optionId: 'allow', name: 'Allow once', kind: 'allow_once' }],
            },
        })
        await waitFor(() => expect(notify).toHaveBeenCalledTimes(1))
        expect(notify.mock.calls[0]![0]).toMatchObject({ body: 'notes · Needs your approval' })
        expect(notify.mock.calls[0]![0].body).not.toContain('secret-token-123')
        expect(setBadge).toHaveBeenLastCalledWith(1)
        // The approval is still waiting: nothing answered it for the user.
        await userEvent.click(screen.getByRole('button', { name: /^update the summary/ }))
        expect(
            await screen.findByRole('alertdialog', { name: 'Approval needed' })
        ).toBeInTheDocument()
        await waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(0))
        expect(notify).toHaveBeenCalledTimes(1)
    })

    it('opens the chat when the host reports the notification was opened', async () => {
        let open: ((id: string) => void) | undefined
        const setup = scriptedSetup()
        await mount(
            setup,
            host({
                onNotificationOpen: handler => {
                    open = handler
                    return () => undefined
                },
            }),
            '/work/notes'
        )
        await screen.findByRole('button', { name: /^Rename the draft files/ })
        open?.('past-3')
        await waitFor(() => expect(storeFor(setup.client).getSnapshot().activeId).toBe('past-3'))
    })
})

describe('ChatShell: folder grants', () => {
    it('asks the host for access to the folder of the chat in view, once per folder', async () => {
        const requestWorkspace = vi.fn().mockResolvedValue(false)
        const setup = scriptedSetup()
        await mount(setup, host({ requestWorkspace }), '/work/notes')
        await waitFor(() => expect(requestWorkspace).toHaveBeenCalledWith('/work/notes'))
        await userEvent.click(await screen.findByRole('button', { name: /^Fix the pricing table/ }))
        await waitFor(() => expect(requestWorkspace).toHaveBeenCalledWith('/work/launch-site'))
        expect(requestWorkspace).toHaveBeenCalledTimes(2)
        // Refused: the chat still opened.
        expect(storeFor(setup.client).getSnapshot().activeId).toBe('past-4')
    })
})
