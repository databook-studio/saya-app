import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { SPENDING, WIRE } from '../../test/spending-report'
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

async function mount(helper: object = {}, spending = false) {
    const setup = fakeSetup()
    const [parent, child] = LISTED
    const saya = { parentSessionId: 'p1', ...helper }
    setup.engine.on('session/list', () => ({ sessions: [parent, { ...child, _meta: { saya } }] }))
    if (spending)
        setup.engine.on('initialize', () => ({
            ...INIT,
            agentCapabilities: {
                ...INIT.agentCapabilities,
                _meta: { saya: { setup: { version: 3 }, spending: SPENDING } },
            },
        }))
    setup.engine.on('_saya/spending/get', () => WIRE)
    setup.engine.on('session/load', params =>
        params.sessionId === 'c1'
            ? { _meta: { saya: { ...saya, readOnly: true } } }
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
        expect(screen.queryByRole('textbox', { name: 'Message' })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Back to the parent chat' }))
        await waitFor(() =>
            expect(screen.getByRole('textbox', { name: 'Message' })).toBeInTheDocument()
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

    const open = async (name: RegExp) => {
        await userEvent.click(await screen.findByRole('button', { name }))
        return (await screen.findByText('Worker chat — read only')).closest('[role=status]')!
    }

    it('says on its own page that a limit cut it off, with the way to raise it', async () => {
        const stop = { reason: 'cost', spending: { limit: 'day', amount: 5, spent: 5.1 } }
        await mount({ description: 'Check the sheet', status: 'failed', stopped: stop }, true)
        const note = await open(/Check the sheet/)
        expect(note).toHaveTextContent(
            'It stopped before it was done: the spending limit for today is reached. $5.10 of $5.00 is spent.'
        )
        await userEvent.click(
            within(note as HTMLElement).getByRole('button', { name: 'Raise the limit' })
        )
        expect(await screen.findByRole('form', { name: 'Limit for each day' })).toBeVisible()
    })

    it.each([
        ['failed', 'It did not finish.'],
        ['cancelled', 'It was stopped before it was done.'],
        ['running', 'It is still working.'],
    ])('says on its own page that it %s', async (status, words) => {
        await mount({ description: 'Check the sheet', status })
        expect(await open(/Check the sheet/)).toHaveTextContent(words)
    })

    it('says no more than before of one that finished, or that an older engine saved', async () => {
        await mount({ description: 'Check the sheet', status: 'done' })
        expect(await open(/Check the sheet/)).toHaveTextContent(
            /^Worker chat — read onlyBack to the parent chat$/
        )
    })

    it('follows one that ends while its page is open', async () => {
        const { engine } = await mount({ description: 'Check the sheet', status: 'running' })
        const note = await open(/Check the sheet/)
        const params = { sessionId: 'p1', parentSessionId: 'p1', childSessionId: 'c1', title: 'x' }
        act(() =>
            engine.send({ method: '_saya/childSession', params: { ...params, status: 'failed' } })
        )
        await waitFor(() => expect(note).toHaveTextContent('It did not finish.'))
    })
})
