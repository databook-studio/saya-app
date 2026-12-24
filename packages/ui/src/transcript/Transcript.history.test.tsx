import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { sessionReducer, type SessionAction } from '../state/reducer'
import { emptySession } from '../state/session-view'
import { Transcript } from './Transcript'

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))
const say = (t: string): SessionAction => ({
    type: 'update',
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } } as never,
})
const turn = (n: number): SessionAction[] => [
    { type: 'prompt_sent', text: `question ${n}` },
    say(`answer ${n}`),
    { type: 'prompt_done', stopReason: 'end_turn', messageId: `msg-${n}` },
]
const twoTurns = () => build(...turn(1), ...turn(2))

const show = (session: ReturnType<typeof build>, history?: object, onEdit = vi.fn()) =>
    render(<Transcript session={session} onOpenLink={vi.fn()} onEdit={onEdit} history={history} />)

describe('Transcript: rewind and fork', () => {
    it('offers "Rewind to here…" on a user message that has an earlier turn, and hands over where to', async () => {
        const rewind = vi.fn()
        show(twoTurns(), { rewind })
        const buttons = screen.getAllByRole('button', { name: 'Rewind to here…' })
        expect(buttons).toHaveLength(1)
        await userEvent.click(buttons[0]!)
        expect(rewind).toHaveBeenCalledWith({ target: 'msg-1', text: 'question 2' })
    })

    it('offers "Fork from here" on every message of a named turn', async () => {
        const fork = vi.fn()
        show(twoTurns(), { fork })
        const buttons = screen.getAllByRole('button', { name: 'Fork from here' })
        expect(buttons).toHaveLength(4)
        await userEvent.click(buttons[3]!)
        expect(fork).toHaveBeenCalledWith('msg-2')
        await userEvent.click(buttons[0]!)
        expect(fork).toHaveBeenLastCalledWith('msg-1')
    })

    it('offers neither without the host operations or without ids', () => {
        show(twoTurns())
        expect(screen.queryByRole('button', { name: /Rewind to here/ })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Fork from here' })).toBeNull()
    })

    it('offers neither on a message the engine has not named', () => {
        const unnamed = build(
            { type: 'prompt_sent', text: 'one' },
            say('a'),
            { type: 'prompt_done', stopReason: 'end_turn' },
            { type: 'prompt_sent', text: 'two' },
            say('b'),
            { type: 'prompt_done', stopReason: 'end_turn' }
        )
        show(unnamed, { rewind: vi.fn(), fork: vi.fn() })
        expect(screen.queryByRole('button', { name: /Rewind to here/ })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Fork from here' })).toBeNull()
    })

    it('offers neither while the chat is running', () => {
        const running = build(...turn(1), { type: 'prompt_sent', text: 'question 2' })
        show(running, { rewind: vi.fn(), fork: vi.fn() })
        expect(screen.queryByRole('button', { name: /Rewind to here/ })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Fork from here' })).toBeNull()
    })

    it('"Edit and resend" points at rewinding when that is available', () => {
        show(twoTurns(), { rewind: vi.fn() })
        const edits = screen.getAllByRole('button', { name: 'Edit and resend' })
        expect(edits[1]).toHaveAttribute('title', expect.stringContaining('Rewind and edit'))
        expect(edits[0]).toHaveAttribute('title', expect.not.stringContaining('Rewind and edit'))
    })
})
