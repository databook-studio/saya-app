import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { sessionReducer, type SessionAction } from '../state/reducer'
import { emptySession } from '../state/session-view'
import { Transcript } from './Transcript'

const update = (u: Record<string, unknown>): SessionAction => ({
    type: 'update',
    update: u as never,
})
const edit = (id: string, path: string, newText: string): SessionAction =>
    update({
        sessionUpdate: 'tool_call',
        toolCallId: id,
        title: `Edit ${id}`,
        kind: 'edit',
        status: 'completed',
        content: [{ type: 'diff', path, oldText: null, newText }],
    })
const run = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))

describe('Transcript: changes this turn', () => {
    it('adds a card after a turn that edited files, and opening a file asks for the Changes pane', async () => {
        const onShowChange = vi.fn()
        const session = run({ type: 'prompt_sent', text: 'go' }, edit('a', '/w/a.md', 'x\ny\n'), {
            type: 'prompt_done',
            stopReason: 'end_turn',
        })
        render(
            <Transcript
                session={session}
                folder="/w"
                onOpenLink={vi.fn()}
                onShowChange={onShowChange}
            />
        )
        const card = screen.getByRole('region', { name: 'Changes this turn' })
        await userEvent.click(within(card).getByRole('button', { name: /a\.md/ }))
        expect(onShowChange).toHaveBeenCalledWith('/w/a.md')
    })

    it('adds no card while the turn is running or when nothing was edited', () => {
        const running = run({ type: 'prompt_sent', text: 'go' }, edit('a', '/w/a.md', 'x\n'))
        const { rerender } = render(
            <Transcript session={running} folder="/w" onOpenLink={vi.fn()} />
        )
        expect(screen.queryByRole('region', { name: 'Changes this turn' })).toBeNull()
        const talk = run(
            { type: 'prompt_sent', text: 'hi' },
            { type: 'prompt_done', stopReason: 'end_turn' }
        )
        rerender(<Transcript session={talk} folder="/w" onOpenLink={vi.fn()} />)
        expect(screen.queryByRole('region', { name: 'Changes this turn' })).toBeNull()
    })
})
