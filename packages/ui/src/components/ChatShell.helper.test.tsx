import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const LISTED = [
    { sessionId: 'p1', cwd: '/work', title: 'Parent chat', updatedAt: '2026-03-01T00:00:00Z' },
    {
        sessionId: 'c1',
        cwd: '/work',
        title: 'look around',
        _meta: { saya: { parentSessionId: 'p1' } },
    },
]

async function mount() {
    const setup = fakeSetup()
    setup.engine.on('session/list', () => ({ sessions: LISTED }))
    setup.engine.on('session/load', params =>
        params.sessionId === 'c1'
            ? { _meta: { saya: { readOnly: true, parentSessionId: 'p1' } } }
            : { modes: undefined }
    )
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return setup
}

describe('ChatShell: a helper chat', () => {
    it('opens read-only: the composer is replaced by a note and a way back to the parent', async () => {
        await mount()
        await userEvent.click(await screen.findByRole('button', { name: /look around/ }))
        expect(await screen.findByText('Worker chat — read only')).toBeInTheDocument()
        expect(screen.queryByRole('combobox', { name: 'Message' })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Back to the parent chat' }))
        await waitFor(() =>
            expect(screen.getByRole('combobox', { name: 'Message' })).toBeInTheDocument()
        )
        expect(screen.queryByText('Worker chat — read only')).toBeNull()
    })

    it('shows the helper under its parent and sends nothing to it', async () => {
        const { engine } = await mount()
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        expect(
            await within(nav).findByRole('list', { name: 'Worker chats of Parent chat' })
        ).toBeInTheDocument()
        await userEvent.click(within(nav).getByRole('button', { name: /look around/ }))
        await screen.findByText('Worker chat — read only')
        expect(engine.count('session/prompt')).toBe(0)
    })
})
