import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { historyEngine, saved } from '../../test/history-engine'
import { memory } from '../../test/no-folder-shell'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

/** Five chats, three of them archived, on pages of two. */
async function mount(remove = true) {
    const made = historyEngine(saved(5), { pageSize: 2, remove })
    const meta = memory({ c2: { archived: true }, c4: { archived: true }, c5: { archived: true } })
    const host = { openExternal: vi.fn(), metadata: meta, memory: memory({}) }
    render(<ChatShell client={made.client} host={host} workspace="/work/notes" />)
    const store = storeFor(made.client)
    await waitFor(() => expect(store.getSnapshot().list.status).toBe('ready'))
    const nav = () => within(screen.getByRole('navigation', { name: 'Sessions' }))
    await userEvent.click(await nav().findByRole('button', { name: /^Archived/ }))
    return { ...made, store, nav }
}

const all = () => screen.queryByRole('button', { name: 'Delete all archived…' })
const open = async () => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete all archived…' }))
    return screen.findByRole('alertdialog')
}
const kept = (s: { records: { sessionId: string }[] }) => s.records.map(r => r.sessionId)

describe('deleting every archived chat', () => {
    it('names the number, older pages included, and deletes only those', async () => {
        const s = await mount()
        const dialog = await open()
        expect(dialog).toHaveTextContent('3 archived chats and their history are deleted for good.')
        expect(s.engine.count('session/delete')).toBe(0)
        await userEvent.click(within(dialog).getByRole('button', { name: 'Delete 3 chats' }))
        await waitFor(() => expect(kept(s)).toEqual(['c1', 'c3']))
    })

    it('stops at the first refusal and says what is left', async () => {
        const s = await mount()
        s.refusals.set('c4', 'unappliedChanges')
        const dialog = await open()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Delete 3 chats' }))
        expect(
            await screen.findByText(
                '1 deleted, 2 still there. “Chat 4” was not deleted: its workers made changes ' +
                    'that were not applied.'
            )
        ).toBeInTheDocument()
        expect(kept(s)).toEqual(['c1', 'c3', 'c4', 'c5'])
        expect(s.engine.count('session/delete')).toBe(2)
    })

    it('is not offered where chats cannot be deleted', async () => {
        await mount(false)
        expect(all()).toBeNull()
    })
})
