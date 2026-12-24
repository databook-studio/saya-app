import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RequestTimeoutError, RpcError } from '@saya/acp-client'
import { fakeSetup, MODES, SILENT } from '../../test/fake-engine'
import { errorMessage } from '../state/engine-status'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const box = () => screen.getByRole('combobox', { name: 'Message' })
const RATE = 'the provider is rate limiting; trying again in 8 s (2 of 8)'
const AGAIN = 'the provider is rate limiting; trying again in 16 s (3 of 8)'

async function running() {
    const setup = fakeSetup()
    setup.engine.on('session/new', () => ({ sessionId: 's1', modes: MODES, configOptions: [] }))
    setup.engine.on('session/prompt', () => SILENT)
    render(<ChatShell client={setup.client} workspace="/w" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(box()).toBeEnabled())
    await userEvent.type(box(), 'hello{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    const store = storeFor(setup.client)
    const thought = (text: string) =>
        act(async () =>
            setup.engine.update('s1', {
                sessionUpdate: 'agent_thought_chunk',
                content: { type: 'text', text },
            })
        )
    const fail = () =>
        act(async () => {
            const frame = setup.engine.received.find(f => f.method === 'session/prompt')!
            setup.engine.send({
                id: frame.id,
                error: { code: -32603, message: 'The provider is rate limiting. Try again later.' },
            })
        })
    return { ...setup, store, thought, fail }
}

describe('retry notices', () => {
    it('shows the latest one beside Working, never as rows, and drops it when text arrives', async () => {
        const s = await running()
        await s.thought(`${RATE}\n`)
        expect(await screen.findByText(/trying again in 8 s \(2 of 8\)/)).toHaveClass('saya-retry')
        await s.thought(`${AGAIN}\n`)
        await waitFor(() => expect(screen.queryByText(/in 8 s/)).toBeNull())
        expect(screen.getAllByText(/trying again/i)).toHaveLength(1)
        expect(s.store.getSnapshot().sessions['s1']!.items.map(i => i.kind)).toEqual(['user'])
        await act(async () => s.engine.chunk('s1', 'here'))
        await waitFor(() => expect(screen.queryByText(/trying again/i)).toBeNull())
    })

    it('keeps real thinking that merely mentions trying again', async () => {
        const s = await running()
        await s.thought('I will keep trying again until the test passes.')
        await waitFor(() =>
            expect(s.store.getSnapshot().sessions['s1']!.items.map(i => i.kind)).toEqual([
                'user',
                'thought',
            ])
        )
    })
})

describe('a failed turn', () => {
    it('shows the plain sentence and sends the message again on Try again', async () => {
        const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
        const s = await running()
        await s.fail()
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent('The provider is rate limiting. Try again later.')
        expect(alert.textContent).not.toMatch(/session\/prompt|-32603/)
        expect(warn.mock.calls.flat().join(' ')).toContain('session/prompt')
        await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(s.engine.count('session/prompt')).toBe(2))
        expect(box()).toHaveValue('')
        warn.mockRestore()
    })
})

describe('errorMessage', () => {
    it('names no method and no code', () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {})
        expect(errorMessage(new RpcError('session/load', -32600, 'open elsewhere'))).toBe(
            'open elsewhere'
        )
        expect(errorMessage(new RequestTimeoutError('session/list', 30000))).toBe(
            'The engine did not answer in time.'
        )
        vi.restoreAllMocks()
    })
})
