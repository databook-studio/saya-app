import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { phaseEngine } from '../../test/phase-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

async function mount() {
    const setup = phaseEngine(true, 2)
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().engine.state).toBe('ready'))
    await act(() => store.newSession())
    setup.engine.on('_saya/session/review', () => SILENT)
    return { ...setup, store }
}

const tool = (id: string, status: string) => ({
    sessionUpdate: id.endsWith('b') ? 'tool_call_update' : 'tool_call',
    toolCallId: id,
    title: 'Read file',
    kind: 'read',
    status,
})

const box = () => screen.getByRole('combobox', { name: 'Message' })

beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn()
})

describe('ChatShell: a review turn', () => {
    it('keeps Stop through the review, even while it streams tool calls', async () => {
        const { engine } = await mount()
        await userEvent.click(await screen.findByRole('button', { name: 'Review' }))
        await screen.findByRole('button', { name: 'Stop' })
        act(() => engine.update('s1', tool('t1', 'in_progress')))
        act(() => engine.update('s1', tool('t1b', 'completed')))
        expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
    })

    it('stops a review with session/cancel and ends the chat stopped', async () => {
        const { engine } = await mount()
        await userEvent.click(await screen.findByRole('button', { name: 'Review' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Stop' }))
        await waitFor(() => expect(engine.count('session/cancel')).toBe(1))
        expect(await screen.findByRole('button', { name: 'Stopping' })).toBeDisabled()
        act(() => engine.reply('_saya/session/review', { stopReason: 'cancelled' }))
        await waitFor(() => expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull())
        expect(screen.getByText(/stopped/i)).toBeInTheDocument()
    })

    it('does not start a second review while one runs', async () => {
        const { engine, store } = await mount()
        await userEvent.click(await screen.findByRole('button', { name: 'Review' }))
        await waitFor(() => expect(engine.count('_saya/session/review')).toBe(1))
        await act(async () => void (await store.review()))
        expect(engine.count('_saya/session/review')).toBe(1)
    })

    it('queues a message typed during the review and sends it after', async () => {
        const { engine } = await mount()
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Review' }))
        await screen.findByRole('button', { name: 'Stop' })
        await userEvent.type(box(), 'and then?{Enter}')
        const tray = await screen.findByRole('list', { name: 'Queued messages' })
        expect(within(tray).getByText('and then?')).toBeInTheDocument()
        expect(engine.count('session/prompt')).toBe(0)
        act(() => engine.reply('_saya/session/review', { stopReason: 'end_turn' }))
        await waitFor(() => expect(engine.count('session/prompt')).toBe(1))
    })

    it('queues a message the engine refuses as busy instead of showing the code', async () => {
        const { engine, store } = await mount()
        let busy = true
        engine.on('session/prompt', () => {
            if (busy) throw { code: -32001, message: 'a prompt is already running on this session' }
            return { stopReason: 'end_turn' }
        })
        await userEvent.type(box(), 'hello{Enter}')
        await waitFor(() => expect(engine.count('session/prompt')).toBe(1))
        expect(screen.queryByText(/-32001|already running/)).toBeNull()
        expect(await screen.findByRole('list', { name: 'Queued messages' })).toBeInTheDocument()
        expect(store.getSnapshot().sessions.s1?.turn.status).toBe('running')
        expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
        busy = false
        await waitFor(() => expect(engine.count('session/prompt')).toBeGreaterThan(1), {
            timeout: 5000,
        })
        await waitFor(() =>
            expect(screen.queryByRole('list', { name: 'Queued messages' })).toBeNull()
        )
        expect(screen.getAllByText('hello').length).toBeGreaterThan(0)
    })
})
