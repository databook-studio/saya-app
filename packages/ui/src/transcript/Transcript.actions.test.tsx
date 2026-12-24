import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sessionReducer, type SessionAction } from '../state/reducer'
import { emptySession } from '../state/session-view'
import { Transcript } from './Transcript'

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))
const say = (t: string): SessionAction => ({
    type: 'update',
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: t } } as never,
})
const asked = (text: string): SessionAction => ({ type: 'prompt_sent', text })
const done = (): SessionAction => ({ type: 'prompt_done', stopReason: 'end_turn' })

const twoTurns = () =>
    build(
        asked('first question'),
        say('first answer'),
        done(),
        asked('second'),
        say('last'),
        done()
    )

const show = (session: ReturnType<typeof build>, over: Record<string, unknown> = {}) =>
    render(<Transcript session={session} onOpenLink={vi.fn()} {...over} />)

afterEach(() => vi.restoreAllMocks())

describe('Transcript: message actions', () => {
    it('copies any message, yours or Saya’s, to the clipboard', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
        show(twoTurns())
        const copies = screen.getAllByRole('button', { name: 'Copy message' })
        expect(copies).toHaveLength(4)
        await userEvent.click(copies[0]!)
        expect(writeText).toHaveBeenLastCalledWith('first question')
        await userEvent.click(copies[3]!)
        expect(writeText).toHaveBeenLastCalledWith('last')
    })

    it('offers "Edit and resend" on your messages, saying it sends a new message, and hands over the text', async () => {
        const onEdit = vi.fn()
        show(twoTurns(), { onEdit })
        const edits = screen.getAllByRole('button', { name: 'Edit and resend' })
        expect(edits).toHaveLength(2)
        expect(edits[0]).toHaveAttribute('title', expect.stringContaining('Sends as a new message'))
        await userEvent.click(edits[1]!)
        expect(onEdit).toHaveBeenCalledWith('second')
    })

    it('offers Retry on the last reply only, and resends the prompt before it', async () => {
        const onRetry = vi.fn()
        show(twoTurns(), { onRetry })
        const retries = screen.getAllByRole('button', { name: 'Retry' })
        expect(retries).toHaveLength(1)
        const row = retries[0]!.closest('.saya-row-agent') as HTMLElement
        expect(within(row).getByText('last')).toBeInTheDocument()
        await userEvent.click(retries[0]!)
        expect(onRetry).toHaveBeenCalledWith('second')
    })

    it('hides Retry and Edit while a reply is streaming, and without a handler', () => {
        const running = build(asked('go'), say('partial'))
        show(running, { onRetry: vi.fn(), onEdit: vi.fn() })
        expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Edit and resend' })).toBeNull()
        expect(screen.getAllByRole('button', { name: 'Copy message' })).toHaveLength(2)
    })

    it('has no Retry or Edit when the host gives no handler', () => {
        show(twoTurns())
        expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Edit and resend' })).toBeNull()
    })
})
