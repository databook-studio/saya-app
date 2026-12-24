import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeSetup, MODES, SILENT } from '../../test/fake-engine'
import type { ChatFolderHost } from '../state/chat-folders'
import { storeFor } from '../state/hooks'
import { setChatsRoot } from '../utils/format'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const ROOT = '/data/app/chats'
const FOLDER = `${ROOT}/2026-01-02-0a1b2c3d`

const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async () => undefined),
})

function folders(over: Partial<ChatFolderHost> = {}): ChatFolderHost {
    return {
        root: vi.fn(async () => ROOT),
        create: vi.fn(async () => FOLDER),
        open: vi.fn(async () => false),
        save: vi.fn(async () => null),
        remove: vi.fn(async () => 'deleted' as const),
        ...over,
    }
}

function engine(mode = 'ask') {
    const setup = fakeSetup()
    let current = mode
    const modes = () => ({
        currentModeId: current,
        availableModes: [
            ...MODES.availableModes,
            { id: 'bypass', name: 'Bypass', dangerous: true },
        ],
    })
    setup.engine.on('initialize', () => ({
        protocolVersion: 1,
        agentInfo: { name: 'saya', version: '0.5.11' },
        authMethods: [],
        agentCapabilities: {
            loadSession: true,
            promptCapabilities: {},
            sessionCapabilities: { close: {}, list: {} },
            _meta: { saya: { bypass: { allowed: true }, review: { version: 1 } } },
        },
    }))
    setup.engine.on('session/new', () => ({ sessionId: 's1', modes: modes(), configOptions: [] }))
    setup.engine.on('session/set_mode', p => {
        current = p.modeId as string
        return {}
    })
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    setup.engine.on('session/close', () => ({}))
    return setup
}

const listed = (setup: ReturnType<typeof engine>, ...rows: [string, string, string][]) =>
    setup.engine.on('session/list', () => ({
        sessions: rows.map(([sessionId, cwd, title]) => ({ sessionId, cwd, title })),
    }))

async function mount(setup: ReturnType<typeof engine>, over: Partial<ChatHost> = {}) {
    const host: ChatHost = {
        openExternal: vi.fn(),
        chatFolders: folders(),
        gitBranch: vi.fn(async () => 'main'),
        requestWorkspace: vi.fn(async () => true),
        revealPath: vi.fn(),
        ...over,
    }
    render(<ChatShell client={setup.client} host={host} />)
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().engine.state).toBe('ready'))
    await waitFor(() => expect(store.getSnapshot().chatsRoot).toBe(ROOT))
    return { host, store, chats: host.chatFolders as ChatFolderHost }
}

const box = () => screen.findByRole('combobox', { name: 'Message' })
const sidebar = () => screen.getByRole('navigation', { name: 'Sessions' })
const sent = (setup: ReturnType<typeof engine>, method: string) =>
    setup.engine.received
        .filter(f => f.method === method)
        .map(f => f.params as Record<string, string>)

afterEach(() => setChatsRoot(undefined))

describe('ChatShell: a chat without a folder', () => {
    it('the start screen takes a message at once and offers a folder as the other choice', async () => {
        const { chats } = await mount(engine(), { pickWorkspace: vi.fn(async () => null) })
        expect(await box()).toBeEnabled()
        expect(screen.getByRole('button', { name: 'Choose a folder' })).toBeInTheDocument()
        expect(screen.getByText(/files stay in the chat until you save them/i)).toBeInTheDocument()
        expect(chats.create).not.toHaveBeenCalled()
    })

    it('keeps the folders used before one click away', async () => {
        const { store } = await mount(engine(), {
            settings: memory({ restoreLastChat: false }),
            memory: memory({ recent: ['/w/site'] }),
        })
        const start = await screen.findByRole('region', { name: 'Get started' })
        await userEvent.click(within(start).getByRole('button', { name: 'site' }))
        expect(store.getSnapshot().workspace).toBe('/w/site')
    })

    it('makes the folder only on the first send, and remembers no folder for it', async () => {
        const setup = engine()
        const kept = memory()
        const { chats, store, host } = await mount(setup, { memory: kept })
        await userEvent.type(await box(), 'hello{Enter}')
        await waitFor(() => expect(sent(setup, 'session/prompt')).toHaveLength(1))
        expect(chats.create).toHaveBeenCalledTimes(1)
        expect(sent(setup, 'session/new')[0]?.cwd).toBe(FOLDER)
        expect(store.getSnapshot().workspace).toBe('')
        expect(host.gitBranch).not.toHaveBeenCalledWith(FOLDER)
        expect(kept.save).not.toHaveBeenCalledWith(
            expect.objectContaining({ recent: expect.arrayContaining([FOLDER]) })
        )
        expect(screen.queryByRole('button', { name: /^Branch/ })).toBeNull()
        expect(screen.queryByText('2026-01-02-0a1b2c3d')).toBeNull()
    })

    it('gives the message back when the folder cannot be made', async () => {
        const setup = engine()
        await mount(setup, {
            chatFolders: folders({
                create: () => Promise.reject({ kind: 'workspace', message: 'the disk is full' }),
            }),
        })
        const field = await box()
        await userEvent.type(field, 'hello{Enter}')
        expect(await screen.findByText('the disk is full')).toBeInTheDocument()
        await waitFor(() => expect(field).toHaveValue('hello'))
        expect(setup.engine.count('session/new')).toBe(0)
    })

    it.each(['accept-edits', 'bypass'])(
        'starts in Ask although new chats default to %s',
        async mode => {
            const setup = engine()
            await mount(setup, { settings: memory({ defaultMode: mode }) })
            await userEvent.type(await box(), 'hello{Enter}')
            await waitFor(() => expect(sent(setup, 'session/prompt')).toHaveLength(1))
            expect(sent(setup, 'session/set_mode')).toHaveLength(0)
        }
    )

    it('takes the engine out of a mode that acts without asking', async () => {
        const setup = engine('bypass')
        await mount(setup)
        await userEvent.type(await box(), 'hello{Enter}')
        await waitFor(() => expect(sent(setup, 'session/prompt')).toHaveLength(1))
        expect(sent(setup, 'session/set_mode').map(p => p.modeId)).toEqual(['ask'])
    })

    it('never offers Bypass, before or after the first message', async () => {
        const setup = engine()
        const { store } = await mount(setup)
        const menu = () => {
            const picker = screen.getByRole('combobox', { name: 'Mode' })
            expect(within(picker).queryByRole('option', { name: /Bypass/ })).toBeNull()
        }
        await box()
        menu()
        await userEvent.type(await box(), 'hello{Enter}')
        await waitFor(() => expect(store.getSnapshot().activeId).toBe('s1'))
        menu()
        await store.setMode('bypass')
        expect(sent(setup, 'session/set_mode')).toHaveLength(0)
    })

    it('names no path of its own where an approval says where it runs', async () => {
        const setup = engine()
        setup.engine.on('session/prompt', () => {
            setup.engine.send({
                id: 900,
                method: 'session/request_permission',
                params: {
                    sessionId: 's1',
                    toolCall: { toolCallId: 't1', title: 'Write note.txt', kind: 'edit' },
                    options: [{ optionId: 'y', name: 'Allow once', kind: 'allow_once' }],
                },
            })
            return SILENT
        })
        await mount(setup)
        await userEvent.type(await box(), 'hello{Enter}')
        expect(await screen.findByText('This chat’s own folder')).toBeInTheDocument()
        expect(screen.queryByText(FOLDER)).toBeNull()
    })

    it('lists these chats in one group, whatever folder each has', async () => {
        const setup = engine()
        listed(
            setup,
            ['a', FOLDER, 'first idea'],
            ['b', `${ROOT}/2026-01-03-00000000`, 'second idea']
        )
        await mount(setup)
        const group = await within(sidebar()).findByRole('region', { name: 'Folder No folder' })
        expect(within(group).getByRole('button', { name: /^first idea/ })).toBeInTheDocument()
        expect(within(group).getByRole('button', { name: /^second idea/ })).toBeInTheDocument()
        expect(within(sidebar()).queryByText(/2026-01/)).toBeNull()
        expect(within(sidebar()).queryByRole('button', { name: /in a worktree/ })).toBeNull()
    })

    it('starts another from the group, and from the new chat menu', async () => {
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'])
        const { store } = await mount(setup, {
            memory: memory({ recent: ['/w/site'] }),
            settings: memory({ restoreLastChat: false }),
        })
        store.newChatIn('/w/site')
        await userEvent.click(
            await within(sidebar()).findByRole('button', { name: 'New chat in No folder' })
        )
        expect(store.getSnapshot().workspace).toBe('')
        store.newChatIn('/w/site')
        await userEvent.click(within(sidebar()).getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Without a folder' }))
        expect(store.getSnapshot().workspace).toBe('')
    })

    it('has a chip with "Show files" and "Save files to a folder…", and says how many', async () => {
        const save = vi.fn(async () => ({ destination: '/w/out', copied: 3, kept: 1, skipped: 0 }))
        const setup = engine()
        const { host } = await mount(setup, { chatFolders: folders({ save }) })
        await userEvent.type(await box(), 'hello{Enter}')
        const chip = () => screen.findByRole('button', { name: 'Folder: No folder' })
        await waitFor(() => expect(sent(setup, 'session/prompt')).toHaveLength(1))
        await userEvent.click(await chip())
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Show files' }))
        expect(host.revealPath).toHaveBeenCalledWith(FOLDER)
        await userEvent.click(await chip())
        await userEvent.click(
            await screen.findByRole('menuitem', { name: 'Save files to a folder…' })
        )
        expect(save).toHaveBeenCalledWith(FOLDER)
        expect(await screen.findByRole('status', { name: 'Files' })).toHaveTextContent(
            'Copied 3 files to /w/out. 1 file was not copied: something with that name is already there.'
        )
    })

    it('asks the shell about the files before deleting, and keeps the chat on Cancel', async () => {
        const meta = memory()
        const remove = vi.fn(async () => 'cancelled' as const)
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'])
        await mount(setup, { metadata: meta, chatFolders: folders({ remove }) })
        const del = async () => {
            await userEvent.click(screen.getByRole('button', { name: 'Actions for first idea' }))
            await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
        }
        await within(sidebar()).findByRole('button', { name: /^first idea/ })
        await del()
        await waitFor(() => expect(remove).toHaveBeenCalledWith(FOLDER))
        expect(meta.save).not.toHaveBeenCalled()
        remove.mockResolvedValueOnce('kept' as never)
        await del()
        await waitFor(() => expect(meta.save).toHaveBeenCalledWith({ a: { archived: true } }))
        expect(screen.getByRole('status', { name: 'Files' })).toHaveTextContent(FOLDER)
    })

    it('leaves the folder alone while another chat still uses it', async () => {
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'], ['b', FOLDER, 'its fork'])
        const { chats } = await mount(setup)
        await userEvent.click(await screen.findByRole('button', { name: 'Actions for first idea' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
        await waitFor(() =>
            expect(within(sidebar()).queryByRole('button', { name: /^first idea/ })).toBeNull()
        )
        expect(chats.remove).not.toHaveBeenCalled()
    })

    it('archiving touches nothing', async () => {
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'])
        const { chats } = await mount(setup)
        await userEvent.click(await screen.findByRole('button', { name: 'Actions for first idea' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'Archive' }))
        expect(chats.remove).not.toHaveBeenCalled()
    })

    it('opens a chat whose files are gone to be read only, and says so', async () => {
        const open = vi.fn(async () => true)
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'])
        setup.engine.on('session/load', () => ({ modes: MODES, configOptions: [] }))
        await mount(setup, { chatFolders: folders({ open }) })
        await userEvent.click(await within(sidebar()).findByRole('button', { name: /^first idea/ }))
        expect(await screen.findByText(/files are gone/)).toBeInTheDocument()
        expect(screen.queryByRole('combobox', { name: 'Message' })).toBeNull()
        expect(screen.queryByText(/Files stay in this chat/)).toBeNull()
        expect(open).toHaveBeenCalledWith(FOLDER)
        expect(setup.engine.count('session/load')).toBe(1)
    })

    it('tells the settings not to remember anything for a project', async () => {
        const setup = engine()
        await mount(setup)
        await userEvent.type(await box(), 'hello{Enter}')
        await waitFor(() =>
            expect(document.querySelector('.saya-root')).toHaveAttribute('data-no-folder', 'true')
        )
    })

    it('without the host’s chat folders, asks for a folder first as before', async () => {
        const setup = engine()
        render(<ChatShell client={setup.client} host={{ openExternal: vi.fn() }} />)
        expect(
            await screen.findByRole('heading', { name: 'Choose a folder to start' })
        ).toBeInTheDocument()
    })
})
