import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { ChatMetaStore } from '../state/meta-store'
import { engine, FOLDER, listed, memory, mount, sidebar } from '../../test/no-folder-shell'

const row = (name: string) => ({ sessionId: name, cwd: FOLDER, title: name })

async function del(title: string) {
    await userEvent.click(await screen.findByRole('button', { name: `Actions for ${title}` }))
    await userEvent.click(await screen.findByRole('menuitem', { name: /Delete/ }))
}

const gone = (title: RegExp) =>
    waitFor(() => expect(within(sidebar()).queryByRole('button', { name: title })).toBeNull())

describe('deleting a chat whose folder other chats may use', () => {
    it('keeps the folder of an archived chat, which can be brought back', async () => {
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'], ['b', FOLDER, 'put away'])
        const { chats } = await mount(setup, { metadata: memory({ b: { archived: true } }) })
        await del('first idea')
        await gone(/^first idea/)
        expect(chats.remove).not.toHaveBeenCalled()
    })

    it('does not let a deleted chat hold the folder', async () => {
        const meta = memory({ b: { archived: true, deleted: true } })
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'], ['b', FOLDER, 'thrown out'])
        const { chats } = await mount(setup, { metadata: meta })
        await del('first idea')
        await waitFor(() => expect(chats.remove).toHaveBeenCalledWith(FOLDER))
    })

    it('asks the engine about the folder, past what the list holds', async () => {
        const setup = engine()
        // The list is the newest chats only: the one sharing the folder is older than those.
        setup.engine.on('session/list', p => ({
            sessions: p.cwd === FOLDER ? [row('a'), row('older')] : [row('a')],
        }))
        const { chats } = await mount(setup)
        await del('a')
        await gone(/^a/)
        expect(chats.remove).not.toHaveBeenCalled()
    })

    it('keeps the files, and says so, when the other chats cannot be read', async () => {
        const meta = memory()
        const setup = engine()
        listed(setup, ['a', FOLDER, 'first idea'])
        const { chats } = await mount(setup, { metadata: meta })
        await within(sidebar()).findByRole('button', { name: /^first idea/ })
        setup.engine.on('session/list', () => {
            throw new Error('the records cannot be read')
        })
        await del('first idea')
        await waitFor(() =>
            expect(meta.save).toHaveBeenCalledWith({ a: { archived: true, deleted: true } })
        )
        expect(screen.getByRole('status', { name: 'Files' })).toHaveTextContent(FOLDER)
        expect(chats.remove).not.toHaveBeenCalled()
    })
})

describe('the deleted mark', () => {
    it('goes when the chat is brought back', () => {
        const meta = new ChatMetaStore(undefined)
        meta.setDeleted('a')
        expect(meta.getSnapshot()).toEqual({ a: { archived: true, deleted: true } })
        meta.setArchived('a', false)
        expect(meta.getSnapshot()).toEqual({})
    })
})
