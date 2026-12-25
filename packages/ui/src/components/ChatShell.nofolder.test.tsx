import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MODES, SILENT } from '../../test/fake-engine'
import {
    box,
    engine,
    FOLDER,
    folders,
    listed,
    memory,
    mount,
    ROOT,
    sent,
    sidebar,
} from '../../test/no-folder-shell'
import { setChatsRoot } from '../utils/format'
import { ChatShell } from './ChatShell'

afterEach(() => setChatsRoot(undefined))

describe('ChatShell: a chat without a folder', () => {
    it('the start screen takes a message at once and offers a folder as the other choice', async () => {
        const { chats } = await mount(engine(), { pickWorkspace: vi.fn(async () => null) })
        expect(await box()).toBeEnabled()
        expect(screen.getByRole('button', { name: 'Choose a folder' })).toBeInTheDocument()
        expect(screen.getByText(/files stay in the chat until you save them/i)).toBeInTheDocument()
        expect(chats.create).not.toHaveBeenCalled()
    })

    it('has the cursor in the message box on the start screen, ready to type', async () => {
        await mount(engine())
        const field = await box()
        await waitFor(() => expect(field).toHaveFocus())
        await userEvent.keyboard('hello')
        expect(field).toHaveValue('hello')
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

    it('offers "Save files to a folder…" in the chat menu and in Files too', async () => {
        const save = vi.fn(async () => null)
        const setup = engine()
        const files = { list: vi.fn(async () => []), read: vi.fn() } as never
        await mount(setup, { chatFolders: folders({ save }), files })
        await userEvent.type(await box(), 'hello{Enter}')
        await waitFor(() => expect(sent(setup, 'session/prompt')).toHaveLength(1))
        await userEvent.click(await screen.findByRole('button', { name: 'Chat actions' }))
        await userEvent.click(
            await screen.findByRole('menuitem', { name: 'Save files to a folder…' })
        )
        expect(save).toHaveBeenCalledWith(FOLDER)
        await userEvent.click(screen.getByRole('button', { name: 'Show panel' }))
        const panel = within(screen.getByRole('complementary', { name: 'Side panel' }))
        await userEvent.click(panel.getByRole('button', { name: /Files/ }))
        await userEvent.click(panel.getByRole('button', { name: 'Save files to a folder…' }))
        expect(save).toHaveBeenCalledTimes(2)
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
        await waitFor(() =>
            expect(meta.save).toHaveBeenCalledWith({ a: { archived: true, deleted: true } })
        )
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
        setup.engine.on('initialize', () => ({
            protocolVersion: 1,
            agentInfo: { name: 'saya', version: '0.5.11' },
            authMethods: [],
            agentCapabilities: {
                loadSession: true,
                sessionCapabilities: { close: {}, list: {} },
                _meta: {
                    saya: {
                        sessionDetails: {
                            maxInstructionFiles: 1,
                            maxSkills: 1,
                            maxDescriptionChars: 1,
                        },
                        memory: { add: true, forget: true, scopes: ['everywhere', 'project'] },
                    },
                },
            },
        }))
        setup.engine.on('_saya/sessionDetails', () => ({
            instructionFiles: [],
            skills: [],
            context: null,
            memory: { enabled: true, mode: 'off', choices: true, file: '/m', items: [] },
        }))
        await mount(setup)
        await userEvent.type(await box(), 'hello{Enter}')
        await waitFor(() => expect(sent(setup, 'session/prompt')).toHaveLength(1))
        fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
        await userEvent.click(await screen.findByRole('tab', { name: 'Memory' }))
        expect(
            await screen.findByRole('textbox', { name: 'Remember everywhere' })
        ).toBeInTheDocument()
        expect(screen.queryByRole('textbox', { name: 'Remember for this project' })).toBeNull()
    })

    it('without the host’s chat folders, asks for a folder first as before', async () => {
        const setup = engine()
        render(<ChatShell client={setup.client} host={{ openExternal: vi.fn() }} />)
        expect(
            await screen.findByRole('heading', { name: 'Choose a folder to start' })
        ).toBeInTheDocument()
    })
})
