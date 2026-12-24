import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, MODES } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const LEAD = 'This chat can read files but not change them'
const meta = (workspace: unknown) => ({ _meta: { saya: { workspace } } })
const held = { access: 'read-only', reason: 'another saya process holds this folder.' }

async function mount(workspace: unknown) {
    const setup = fakeSetup()
    setup.engine.on('session/new', () => ({
        sessionId: 's1',
        modes: MODES,
        configOptions: [],
        ...(workspace ? meta(workspace) : {}),
    }))
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return setup
}

const box = () => screen.getByRole('combobox', { name: 'Message' })
const send = () => userEvent.type(box(), 'hello{Enter}')
const notice = () => screen.queryByText(/This chat (can read files|has no folder)/)
const change = (engine: ReturnType<typeof fakeSetup>['engine'], workspace: unknown) =>
    act(async () => {
        engine.update('s1', { sessionUpdate: 'session_info_update', ...meta(workspace) })
    })

describe('ChatShell: workspace access notice', () => {
    it('says why a chat cannot change files, above a composer that still works', async () => {
        const { engine } = await mount(held)
        await send()
        const text = await screen.findByText(`${LEAD}: another saya process holds this folder.`)
        expect(text).toHaveAttribute('role', 'status')
        expect(text.compareDocumentPosition(box())).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
        expect(box()).toBeEnabled()
        await userEvent.type(box(), 'again{Enter}')
        await waitFor(() => expect(engine.count('session/prompt')).toBe(2))
    })

    it('ends after the first part when there is no reason', async () => {
        await mount({ access: 'read-only' })
        await send()
        expect(await screen.findByText(`${LEAD}.`)).toBeInTheDocument()
    })

    it('words a chat with no folder', async () => {
        await mount({ access: 'none', reason: 'the folder was removed' })
        await send()
        expect(
            await screen.findByText('This chat has no folder to work in: the folder was removed.')
        ).toBeInTheDocument()
    })

    it('follows later updates: gone when writable, back when held again', async () => {
        const { engine } = await mount(held)
        await send()
        await waitFor(() => expect(notice()).not.toBeNull())
        await change(engine, { access: 'writable' })
        await waitFor(() => expect(notice()).toBeNull())
        await change(engine, { access: 'none' })
        expect(await screen.findByText('This chat has no folder to work in.')).toBeInTheDocument()
    })

    it('shows nothing when the engine does not say, or says writable', async () => {
        const { engine } = await mount(undefined)
        await send()
        await waitFor(() => expect(engine.count('session/prompt')).toBe(1))
        expect(notice()).toBeNull()
        await change(engine, { access: 'writable' })
        expect(notice()).toBeNull()
    })
})

describe('ChatShell: workspace access of recorded chats', () => {
    const LISTED = [
        { sessionId: 'p1', cwd: '/work', title: 'Held chat' },
        { sessionId: 'p2', cwd: '/work', title: 'Free chat' },
        {
            sessionId: 'c1',
            cwd: '/work',
            title: 'look around',
            _meta: { saya: { parentSessionId: 'p1' } },
        },
    ]

    async function recorded() {
        const setup = fakeSetup()
        setup.engine.on('session/list', () => ({ sessions: LISTED }))
        setup.engine.on('session/load', params =>
            params.sessionId === 'p2'
                ? meta({ access: 'writable' })
                : {
                      _meta: {
                          saya: { workspace: held, readOnly: params.sessionId === 'c1' },
                      },
                  }
        )
        render(
            <ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />
        )
        await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
        return screen.getByRole('navigation', { name: 'Sessions' })
    }

    it('belongs to the chat it was said of', async () => {
        const nav = await recorded()
        await userEvent.click(await within(nav).findByRole('button', { name: /^Held chat/ }))
        await waitFor(() => expect(notice()).not.toBeNull())
        await userEvent.click(within(nav).getByRole('button', { name: /^Free chat/ }))
        await waitFor(() => expect(notice()).toBeNull())
    })

    it('is not shown on a worker chat', async () => {
        const nav = await recorded()
        await userEvent.click(await within(nav).findByRole('button', { name: /look around/ }))
        expect(await screen.findByText('Worker chat — read only')).toBeInTheDocument()
        expect(notice()).toBeNull()
    })
})
