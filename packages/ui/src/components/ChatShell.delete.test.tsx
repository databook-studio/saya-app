import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { historyEngine, saved, type Saved } from '../../test/history-engine'
import { remindersHost, timer } from '../../test/reminders-host'
import { FOLDER, folders, memory, ROOT } from '../../test/no-folder-shell'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

async function mount(
    records: Saved[] = saved(3),
    over: {
        host?: Partial<ChatHost>
        meta?: unknown
        app?: unknown
        engine?: Parameters<typeof historyEngine>[1]
    } = {}
) {
    const made = historyEngine(records, over.engine)
    const metadata = memory(over.meta ?? {})
    const app = memory(over.app ?? {})
    const host: ChatHost = { openExternal: vi.fn(), metadata, memory: app, ...over.host }
    render(<ChatShell client={made.client} host={host} workspace="/work/notes" />)
    const store = storeFor(made.client)
    await waitFor(() => expect(store.getSnapshot().list.status).toBe('ready'))
    return { ...made, store, metadata, app }
}

// An open dialog hides the list from assistive technology, so look past that.
const nav = () => document.querySelector<HTMLElement>('nav.saya-sidebar')!
const row = (title: string) =>
    within(nav()).queryByRole('button', { name: `Actions for ${title}`, hidden: true })
async function choose(title: string, item: RegExp) {
    await userEvent.click(
        await within(nav()).findByRole('button', { name: `Actions for ${title}` })
    )
    await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}
const asked = () => screen.findByRole('alertdialog')
const press = async (name: string) =>
    userEvent.click(within(await asked()).getByRole('button', { name }))
const lastSaved = (store: ReturnType<typeof memory>) =>
    JSON.stringify(store.save.mock.calls.at(-1) ?? [])

describe('ChatShell: deleting a chat for good', () => {
    it('asks once in plain words, deletes in the engine, then removes what the app kept', async () => {
        const s = await mount(saved(3), { meta: { c2: { title: 'Roof', pinned: true } } })
        await choose('Roof', /^Delete/)
        const dialog = await asked()
        expect(dialog).toHaveTextContent('The chat and its history are deleted for good.')
        expect(dialog).toHaveTextContent('Files in the project folder stay.')
        expect(dialog).toHaveTextContent('Roof')
        expect(s.engine.count('session/delete')).toBe(0)
        await press('Delete')
        await waitFor(() => expect(row('Roof')).toBeNull())
        expect(screen.queryByRole('alertdialog')).toBeNull()
        await waitFor(() => expect(lastSaved(s.metadata)).not.toContain('Roof'))
    })

    it('leaves the other rows where they were, with the pointer over the list', async () => {
        const s = await mount(saved(5))
        const names = () =>
            Array.from(nav().querySelectorAll('.saya-session-title'), e => e.textContent)
        await userEvent.hover(nav().querySelector<HTMLElement>('.saya-sidebar-scroll')!)
        await choose('Chat 3', /^Delete/)
        await press('Delete')
        await waitFor(() => expect(s.engine.count('session/delete')).toBe(1))
        await waitFor(() => expect(names()).toEqual(['Chat 1', 'Chat 2', 'Chat 4', 'Chat 5']))
    })

    it('does nothing when the person cancels, or the delete fails', async () => {
        const s = await mount()
        await choose('Chat 2', /^Delete/)
        await press('Cancel')
        expect(s.engine.count('session/delete')).toBe(0)
        s.engine.on('session/delete', () => {
            throw new Error('disk')
        })
        const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined)
        await choose('Chat 2', /^Delete/)
        await press('Delete')
        await waitFor(() => expect(s.engine.count('session/delete')).toBe(1))
        quiet.mockRestore()
        expect(row('Chat 2')).not.toBeNull()
    })

    it('gives focus back after Cancel, and keeps it somewhere after a delete', async () => {
        await mount()
        const button = () =>
            within(nav()).getByRole('button', { name: 'Actions for Chat 2', hidden: true })
        const openDelete = async () => {
            button().focus()
            await userEvent.keyboard('{Enter}')
            await userEvent.click(await screen.findByRole('menuitem', { name: /^Delete/ }))
            await asked()
        }
        await openDelete()
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(button()).toHaveFocus())
        await openDelete()
        await press('Delete')
        await waitFor(() =>
            expect(screen.getByRole('searchbox', { name: 'Search chats' })).toHaveFocus()
        )
    })

    it.each([
        [
            'running',
            'The engine says something is still running in this chat.',
            'Close it and delete',
        ],
        [
            'unappliedChanges',
            'Workers in this chat made changes that were not applied.',
            'Delete anyway, the workers’ changes are lost',
        ],
    ])('explains a refusal (%s) and forces only when told to', async (reason, words, button) => {
        const s = await mount()
        // A working chat is one open here: stopping it is closing it.
        await userEvent.click(within(nav()).getByRole('button', { name: /^Chat 2/ }))
        await waitFor(() => expect(s.store.getSnapshot().sessions['c2']).toBeDefined())
        s.refusals.set('c2', reason)
        await choose('Chat 2', /^Delete/)
        await press('Delete')
        await waitFor(async () => expect(await asked()).toHaveTextContent(words))
        expect(row('Chat 2')).not.toBeNull()
        await press(button)
        await waitFor(() => expect(row('Chat 2')).toBeNull())
    })

    it('asks only the shell’s question for a chat with files of its own', async () => {
        const chatFolders = folders({
            confirmRemove: vi.fn(async () => 'delete' as const),
        })
        const s = await mount([{ ...saved(1)[0]!, cwd: FOLDER }], { host: { chatFolders } })
        await choose('Chat 1', /^Delete/)
        await waitFor(() => expect(chatFolders.remove).toHaveBeenCalledWith(FOLDER))
        expect(screen.queryByRole('alertdialog')).toBeNull()
        expect(s.engine.count('session/delete')).toBe(1)
        expect(ROOT).toBeTruthy()
    })

    it('keeps the files when told to, and removes nothing when cancelled', async () => {
        const answers = ['cancel', 'keep'] as const
        let at = 0
        const chatFolders = folders({ confirmRemove: vi.fn(async () => answers[at++]!) })
        const s = await mount([{ ...saved(1)[0]!, cwd: FOLDER }], { host: { chatFolders } })
        await choose('Chat 1', /^Delete/)
        await waitFor(() => expect(chatFolders.confirmRemove).toHaveBeenCalledTimes(1))
        expect(s.engine.count('session/delete')).toBe(0)
        await choose('Chat 1', /^Delete/)
        await waitFor(() => expect(row('Chat 1')).toBeNull())
        expect(chatFolders.remove).not.toHaveBeenCalled()
    })

    it('keeps a folder that a chat on an older page still uses', async () => {
        const chatFolders = folders({ confirmRemove: vi.fn(async () => 'delete' as const) })
        const records = saved(9).map((c, i) => (i === 0 || i === 8 ? { ...c, cwd: FOLDER } : c))
        await mount(records, { host: { chatFolders }, engine: { pageSize: 3 } })
        await choose('Chat 1', /^Delete/)
        expect(await asked()).toHaveTextContent(
            'Its files stay: another chat uses the same folder.'
        )
        await press('Delete')
        await waitFor(() => expect(row('Chat 1')).toBeNull())
        expect(chatFolders.confirmRemove).not.toHaveBeenCalled()
        expect(chatFolders.remove).not.toHaveBeenCalled()
    })

    it('offers to clean up chats that earlier versions only hid', async () => {
        const meta = { c2: { archived: true, deleted: true }, gone: { deleted: true } }
        const s = await mount(saved(3), { meta })
        const dialog = await asked()
        expect(dialog).toHaveTextContent('1 chat you deleted earlier is still stored.')
        expect(row('Chat 2')).toBeNull()
        expect(within(nav()).queryByRole('button', { name: /^Archived/, hidden: true })).toBeNull()
        await press('Delete it')
        await waitFor(() => expect(s.records.map(r => r.sessionId)).toEqual(['c1', 'c3']))
    })

    it('leaves them, hidden, when the person says so, and records which', async () => {
        const meta = { c2: { archived: true, deleted: true } }
        const s = await mount(saved(3), { meta })
        await asked()
        await press('Keep it hidden')
        expect(s.engine.count('session/delete')).toBe(0)
        expect(row('Chat 2')).toBeNull()
        await waitFor(() => expect(lastSaved(s.app)).toContain('"cleanupKept":["c2"]'))
    })

    it('asks by what remains, whatever an earlier build recorded', async () => {
        await mount(saved(3), { meta: { c2: { deleted: true } }, app: { cleanupAsked: true } })
        expect(await asked()).toHaveTextContent('1 chat you deleted earlier is still stored.')
    })

    it('does not ask again about the ones the person chose to keep', async () => {
        const s = await mount(saved(3), {
            meta: { c2: { deleted: true } },
            app: { cleanupKept: ['c2'] },
        })
        await new Promise(r => setTimeout(r, 50))
        expect(screen.queryByRole('alertdialog')).toBeNull()
        expect(s.engine.count('session/delete')).toBe(0)
    })

    it('asks again another time while some of them could not be deleted', async () => {
        const meta = { c2: { deleted: true } }
        const s = await mount(saved(3), { meta })
        await asked()
        s.refusals.set('c2', 'running')
        await press('Delete it')
        await waitFor(() => expect(s.engine.count('session/delete')).toBe(1))
        expect(await screen.findByText(/will be asked about again/)).toBeInTheDocument()
        expect(lastSaved(s.app)).not.toContain('cleanupKept')
    })

    it('never shows a hidden chat among the saved chats a search finds', async () => {
        const meta = { c2: { deleted: true } }
        const s = await mount(saved(3), { meta, app: { cleanupKept: ['c2'] } })
        s.engine.on('_saya/sessions/search', () => ({
            hits: ['c2', 'c9'].map(sessionId => ({
                sessionId,
                cwd: '/work/notes',
                title: `Found ${sessionId}`,
                snippet: 'words',
            })),
            truncated: false,
        }))
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search chats' }), 'words')
        expect(await within(nav()).findByText('Found c9')).toBeInTheDocument()
        expect(within(nav()).queryByText('Found c2')).toBeNull()
    })

    it('says that reminders the chat set stay, only where it set some', async () => {
        const { host } = remindersHost({ ...timer, chat: 'c2', byModel: true })
        await mount(saved(3), { host: { reminders: host } })
        await choose('Chat 2', /^Delete/)
        expect(await asked()).toHaveTextContent('Reminders it set stay.')
        await press('Cancel')
        await choose('Chat 3', /^Delete/)
        expect(await asked()).not.toHaveTextContent('Reminders')
    })

    it('with an engine that cannot delete, hides the chat and says where it still is', async () => {
        const s = await mount(saved(3), { engine: { remove: false } })
        await userEvent.click(
            await within(nav()).findByRole('button', { name: 'Actions for Chat 2' })
        )
        const item = await screen.findByRole('menuitem', { name: /^Delete/ })
        expect(item).toHaveAccessibleName(/removes it from the list/)
        await userEvent.click(item)
        await waitFor(() => expect(row('Chat 2')).toBeNull())
        expect(within(nav()).queryByRole('button', { name: /^Archived/ })).toBeNull()
        expect(s.engine.count('session/delete')).toBe(0)
    })
})

describe('ChatShell: older chats', () => {
    const older = () => within(nav()).queryByRole('button', { name: 'Show older chats' })

    it('shows the newest, and more each time it is asked', async () => {
        await mount(saved(130))
        expect(row('Chat 50')).not.toBeNull()
        expect(row('Chat 51')).toBeNull()
        await userEvent.click(older()!)
        await waitFor(() => expect(row('Chat 100')).not.toBeNull())
        await userEvent.click(older()!)
        await waitFor(() => expect(row('Chat 130')).not.toBeNull())
        expect(older()).toBeNull()
    }, 60_000)

    it('searches chats on pages not read yet', async () => {
        await mount(saved(9), { engine: { pageSize: 3 } })
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search chats' }), 'Chat 8')
        await waitFor(() => expect(row('Chat 8')).not.toBeNull())
    })

    it('draws a match however far back it is', async () => {
        await mount(saved(130))
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search chats' }), 'Chat 129')
        await waitFor(() => expect(row('Chat 129')).not.toBeNull())
    })

    it('finds an archived chat on an older page, and brings it back', async () => {
        await mount(saved(9), { meta: { c8: { archived: true } }, engine: { pageSize: 3 } })
        await userEvent.click(within(nav()).getByRole('button', { name: /^Archived/ }))
        await choose('Chat 8', /^Unarchive/)
        await waitFor(() =>
            expect(within(nav()).queryByRole('button', { name: /^Archived/ })).toBeNull()
        )
        expect(row('Chat 8')).not.toBeNull()
    })
})
