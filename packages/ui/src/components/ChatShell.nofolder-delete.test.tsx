import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { engine, FOLDER, folders, listed, memory, mount, sidebar } from '../../test/no-folder-shell'
import { setChatsRoot } from '../utils/format'

afterEach(() => setChatsRoot(undefined))

/** Deleting or archiving a chat without a folder, where the engine cannot delete. */
describe('ChatShell: removing a chat without a folder', () => {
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
})
