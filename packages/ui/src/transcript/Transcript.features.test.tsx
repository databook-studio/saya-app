import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sessionReducer, type SessionAction } from '../state/reducer'
import { emptySession } from '../state/session-view'
import { Transcript } from './Transcript'

afterEach(() => vi.useRealTimers())

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))
const update = (u: Record<string, unknown>): SessionAction => ({
    type: 'update',
    update: u as never,
})
const text = (t: string) => ({ type: 'text', text: t })
const say = (t: string) => update({ sessionUpdate: 'agent_message_chunk', content: text(t) })
const think = (t: string) => update({ sessionUpdate: 'agent_thought_chunk', content: text(t) })
const tool = (id: string, kind: string, status = 'completed') =>
    update({ sessionUpdate: 'tool_call', toolCallId: id, title: `${kind} ${id}`, kind, status })
const plan = (...status: string[]) =>
    update({
        sessionUpdate: 'plan',
        entries: status.map((s, i) => ({ content: `task ${i + 1}`, priority: 'low', status: s })),
    })
const show = (session: ReturnType<typeof build>) =>
    render(<Transcript session={session} onOpenLink={vi.fn()} />)

describe('Transcript: thinking', () => {
    it('folds the reasoning away by default and shows how long it took', async () => {
        vi.useFakeTimers()
        vi.setSystemTime(1000)
        let session = build(think('weighing options'))
        vi.setSystemTime(5200)
        session = sessionReducer(session, say('Here you go'))
        const { container } = show(session)
        const block = container.querySelector('details.saya-thought') as HTMLDetailsElement
        expect(block.open).toBe(false)
        expect(within(block).getByText('Thinking')).toBeInTheDocument()
        expect(within(block).getByText('4s')).toBeInTheDocument()
        fireEvent.click(within(block).getByText('Thinking'))
        expect(block.open).toBe(true)
        expect(within(block).getByText('weighing options')).toBeInTheDocument()
    })

    it('has no duration while the model is still thinking, and never renders markup', () => {
        const { container } = show(build(think('<img src=x onerror=alert(1)>')))
        expect(screen.getByText('Thinking')).toBeInTheDocument()
        expect(container.querySelector('.saya-thought-time')).toBeNull()
        expect(container.querySelector('img')).toBeNull()
    })
})

describe('Transcript: the plan', () => {
    it('stays open under the conversation while the turn runs, with a spinner on the task in progress', () => {
        const session = build(
            { type: 'prompt_sent', text: 'go' },
            say('Working'),
            plan('completed', 'in_progress', 'pending')
        )
        const { container } = show(session)
        const card = container.querySelector('details.saya-plan') as HTMLDetailsElement
        expect(card.open).toBe(true)
        expect(within(card).getByText('Plan · 1 of 3 done')).toBeInTheDocument()
        const items = within(within(card).getByRole('list', { name: 'Tasks' })).getAllByRole(
            'listitem'
        )
        expect(items.map(i => i.getAttribute('data-status'))).toEqual([
            'completed',
            'in_progress',
            'pending',
        ])
        expect(items[1]!.querySelector('.saya-spin')).not.toBeNull()
        const log = screen.getByRole('log').textContent!
        expect(log.indexOf('Working')).toBeLessThan(log.indexOf('task 1'))
    })

    it('folds into a summary when the turn is done', () => {
        const done = build({ type: 'prompt_sent', text: 'go' }, plan('completed', 'completed'), {
            type: 'prompt_done',
            stopReason: 'end_turn',
        })
        const { container, rerender } = show(done)
        const card = container.querySelector('details.saya-plan') as HTMLDetailsElement
        expect(card.open).toBe(false)
        expect(screen.getByText('All 2 tasks are done.')).toBeInTheDocument()
        rerender(
            <Transcript
                session={build(plan('completed', 'pending'), {
                    type: 'prompt_done',
                    stopReason: 'end_turn',
                })}
                onOpenLink={vi.fn()}
            />
        )
        expect(screen.getByText('Plan · 1 of 2 done')).toBeInTheDocument()
    })

    it('shows nothing without a plan', () => {
        const { container } = show(build(say('hi')))
        expect(container.querySelector('.saya-plan')).toBeNull()
    })
})

describe('Transcript: end of turn', () => {
    it('adds a footer with the time and tokens after each live turn', () => {
        vi.useFakeTimers()
        vi.setSystemTime(0)
        let session = build(update({ sessionUpdate: 'usage_update', used: 100, size: 9000 }))
        session = sessionReducer(session, { type: 'prompt_sent', text: 'go' })
        session = sessionReducer(session, say('Done'))
        vi.setSystemTime(12_000)
        session = sessionReducer(
            session,
            update({ sessionUpdate: 'usage_update', used: 1300, size: 9000 })
        )
        session = sessionReducer(session, { type: 'prompt_done', stopReason: 'end_turn' })
        show(session)
        expect(screen.getByText('Worked for 12s · 1.2k tokens')).toBeInTheDocument()
    })

    it('says why a turn stopped when it did not end normally, and has no footer for history', () => {
        vi.useFakeTimers()
        vi.setSystemTime(0)
        let session = build({ type: 'prompt_sent', text: 'go' }, say('partial'))
        vi.setSystemTime(2000)
        session = sessionReducer(session, { type: 'prompt_done', stopReason: 'max_tokens' })
        const { unmount } = show(session)
        expect(screen.getByText('Worked for 2s · Reached the length limit')).toBeInTheDocument()
        unmount()
        show(build(say('old reply')))
        expect(screen.queryByText(/Worked for/)).toBeNull()
    })
})

describe('Transcript: tool calls', () => {
    it('folds consecutive reads into one line that opens to the calls', async () => {
        show(build(tool('a', 'read'), tool('b', 'read'), tool('c', 'read'), tool('d', 'read')))
        const group = screen.getByRole('region', { name: 'Read 4 files' })
        expect(within(group).queryAllByRole('article')).toHaveLength(0)
        await userEvent.click(within(group).getByRole('button', { name: /Read 4 files/ }))
        expect(within(group).getAllByRole('article')).toHaveLength(4)
    })

    it('shows a spinner on the group while a read is running, and counts failures', () => {
        const running = build(
            { type: 'prompt_sent', text: 'go' },
            tool('a', 'read'),
            tool('b', 'read', 'in_progress')
        )
        const { container, rerender } = show(running)
        expect(container.querySelector('.saya-tool-group .saya-spin')).not.toBeNull()
        rerender(
            <Transcript
                session={build(tool('a', 'read', 'failed'), tool('b', 'read'))}
                onOpenLink={vi.fn()}
            />
        )
        expect(screen.getByText('1 failed')).toBeInTheDocument()
    })

    it('keeps edits and commands as their own rows', () => {
        show(build(tool('a', 'edit'), tool('b', 'edit'), tool('c', 'execute')))
        expect(screen.getAllByRole('article')).toHaveLength(3)
        expect(screen.queryByRole('region')).toBeNull()
    })
})

describe('Transcript: copying a reply', () => {
    it('copies the reply’s own text', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined)
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
        show(build(say('The **answer**')))
        await act(async () => {
            await userEvent.click(screen.getByRole('button', { name: 'Copy message' }))
        })
        expect(writeText).toHaveBeenCalledWith('The **answer**')
        expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument()
        Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    })
})
