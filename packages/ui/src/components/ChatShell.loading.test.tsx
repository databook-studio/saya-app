import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeSetup, MODES, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const box = () => screen.getByRole('combobox', { name: 'Message' })
const HERO = 'What should we work on?'
const SLOW =
    'Still waiting for the engine. Your computer may be asking for permission to read your saved key.'

async function mount() {
    const setup = fakeSetup()
    setup.engine.on('session/list', () => ({
        sessions: [{ sessionId: 'old', cwd: '/w', title: 'old' }],
    }))
    setup.engine.on('session/load', () => SILENT)
    render(<ChatShell client={setup.client} workspace="/w" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(box()).toBeEnabled())
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().list.status).toBe('ready'))
    return { ...setup, store }
}

const refuse = (engine: ReturnType<typeof fakeSetup>['engine'], method: string) => {
    const frame = [...engine.received].reverse().find(f => f.method === method)!
    engine.send({ id: frame.id, error: { code: -32603, message: 'the folder is gone' } })
}

describe('opening a saved chat', () => {
    afterEach(() => void vi.useRealTimers())

    it('says it is opening, keeps what is typed, and sends nothing yet', async () => {
        const s = await mount()
        act(() => void s.store.openSession('old'))
        expect(await screen.findByText('Opening chat…')).toBeInTheDocument()
        expect(screen.queryByText(HERO)).toBeNull()
        await userEvent.type(box(), 'while it loads{Enter}')
        expect(box()).toHaveValue('while it loads')
        expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled()
        expect(s.engine.count('session/prompt')).toBe(0)
        await act(async () => s.engine.reply('session/load', { modes: MODES, configOptions: [] }))
        await waitFor(() => expect(screen.queryByText('Opening chat…')).toBeNull())
        expect(box()).toHaveValue('while it loads')
        expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled()
    })

    it('explains a long wait after ten seconds', async () => {
        const s = await mount()
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
        act(() => void s.store.openSession('old'))
        await act(() => vi.advanceTimersByTimeAsync(9000))
        expect(screen.queryByText(SLOW)).toBeNull()
        await act(() => vi.advanceTimersByTimeAsync(1500))
        expect(screen.getByText(SLOW)).toBeInTheDocument()
    })

    it('keeps the chat in view when it fails, with the reason and Try again', async () => {
        const s = await mount()
        act(() => void s.store.openSession('old'))
        await screen.findByText('Opening chat…')
        await act(async () => refuse(s.engine, 'session/load'))
        expect(await screen.findByRole('alert')).toHaveTextContent('the folder is gone')
        expect(s.store.getSnapshot().activeId).toBe('old')
        expect(screen.queryByText(HERO)).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
        expect(await screen.findByText('Opening chat…')).toBeInTheDocument()
        expect(s.engine.count('session/load')).toBe(2)
    })
})

describe('creating a new chat', () => {
    it('says it is opening, and offers Try again when it fails', async () => {
        const s = await mount()
        s.engine.on('session/new', () => SILENT)
        await userEvent.type(box(), 'hello{Enter}')
        expect(await screen.findByText('Opening chat…')).toBeInTheDocument()
        expect(box()).toBeEnabled()
        await act(async () => refuse(s.engine, 'session/new'))
        expect(await screen.findByRole('alert')).toHaveTextContent('the folder is gone')
        expect(box()).toHaveValue('hello')
        await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(s.engine.count('session/new')).toBe(2))
    })
})
