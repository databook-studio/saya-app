import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { sessionReducer, type SessionAction } from '../state/reducer'
import { emptySession } from '../state/session-view'
import { Transcript } from './Transcript'

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))
const chunk = (text: string): SessionAction => ({
    type: 'update',
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
})
const read = (id: string, title: string): SessionAction => ({
    type: 'update',
    update: {
        sessionUpdate: 'tool_call',
        toolCallId: id,
        title,
        kind: 'read',
        status: 'completed',
    },
})
const thought: SessionAction = {
    type: 'update',
    update: {
        sessionUpdate: 'agent_thought_chunk',
        content: { type: 'text', text: 'weighing the walrus' },
    },
}

function open(session: ReturnType<typeof build>) {
    const view = render(<Transcript session={session} onOpenLink={vi.fn()} findSignal={1} />)
    return { ...view, box: screen.getByRole('searchbox', { name: 'Find in chat' }) }
}
const count = () => screen.getByTestId('find-count')

afterEach(() => vi.unstubAllGlobals())

describe('Find in chat', () => {
    it('counts matches in messages and steps, and steps through them', async () => {
        const session = build(
            { type: 'prompt_sent', text: 'Where is the apple?' },
            read('t1', 'Read apple.md'),
            chunk('The **app**le is in the APPLE box.')
        )
        const { box } = open(session)
        expect(box).toHaveFocus()
        await userEvent.type(box, 'apple')
        await waitFor(() => expect(count()).toHaveTextContent('1 of 4'))
        await userEvent.keyboard('{Enter}')
        expect(count()).toHaveTextContent('2 of 4')
        await userEvent.keyboard('{Shift>}{Enter}{/Shift}{Shift>}{Enter}{/Shift}')
        expect(count()).toHaveTextContent('4 of 4')
        await userEvent.click(screen.getByRole('button', { name: 'Next match' }))
        expect(count()).toHaveTextContent('1 of 4')
    })

    it('says when nothing matches, and never counts the labels around a message', async () => {
        const { box } = open(build({ type: 'prompt_sent', text: 'hello' }))
        await userEvent.type(box, 'You:')
        await waitFor(() => expect(count()).toHaveTextContent('No matches'))
    })

    it('closes on Escape and gives the focus back', async () => {
        const session = build(chunk('apple'))
        const element = (signal: number) => (
            <>
                <button type="button">before</button>
                <Transcript session={session} onOpenLink={vi.fn()} findSignal={signal} />
            </>
        )
        const { rerender } = render(element(0))
        screen.getByRole('button', { name: 'before' }).focus()
        rerender(element(1))
        expect(screen.getByRole('searchbox', { name: 'Find in chat' })).toHaveFocus()
        await userEvent.keyboard('{Escape}')
        expect(screen.queryByRole('search')).toBeNull()
        expect(screen.getByRole('button', { name: 'before' })).toHaveFocus()
        rerender(element(2))
        expect(screen.getByRole('search')).toBeInTheDocument()
    })

    it('opens a collapsed step group and a thinking block that hold the match', async () => {
        const session = build(thought, read('t1', 'Read a.md'), read('t2', 'Read zebra.md'))
        const { box, container } = open(session)
        await userEvent.type(box, 'zebra')
        await waitFor(() =>
            expect(
                screen.getByRole('article', { name: 'Tool call: Read zebra.md' })
            ).toBeInTheDocument()
        )
        expect(count()).toHaveTextContent('1 of 1')
        await userEvent.clear(box)
        await userEvent.type(box, 'walrus')
        await waitFor(() => expect(container.querySelector('details')).toHaveAttribute('open'))
    })

    it('keeps the count right while the reply streams in', async () => {
        const session = build(chunk('apple'))
        const { box, rerender } = open(session)
        await userEvent.type(box, 'apple')
        await waitFor(() => expect(count()).toHaveTextContent('1 of 1'))
        rerender(
            <Transcript
                session={sessionReducer(session, chunk(' and apple'))}
                onOpenLink={vi.fn()}
                findSignal={1}
            />
        )
        await waitFor(() => expect(count()).toHaveTextContent('1 of 2'))
    })

    it('paints through the highlight API, and clears it on close', async () => {
        const marks = new Map<string, Range[]>()
        vi.stubGlobal('CSS', { highlights: marks })
        vi.stubGlobal(
            'Highlight',
            class extends Array<Range> {
                constructor(...ranges: Range[]) {
                    super()
                    this.push(...ranges)
                }
            }
        )
        const { box } = open(build(chunk('apple apple')))
        await userEvent.type(box, 'apple')
        await waitFor(() => expect(marks.get('saya-find')).toHaveLength(2))
        expect(marks.get('saya-find-current')?.[0]?.toString()).toBe('apple')
        await userEvent.keyboard('{Escape}')
        expect(marks.size).toBe(0)
    })

    it('outlines the block instead where the browser has no highlight API', async () => {
        const { box, container } = open(build(chunk('apple')))
        await userEvent.type(box, 'apple')
        await waitFor(() => expect(container.querySelector('.saya-find-current')).not.toBeNull())
        await userEvent.keyboard('{Escape}')
        expect(container.querySelector('.saya-find-current')).toBeNull()
    })

    it('works on a thousand rows', async () => {
        let session = build()
        for (let i = 0; i < 1000; i++)
            session = sessionReducer(session, { type: 'prompt_sent', text: `row ${i} needle` })
        const { box } = open(session)
        fireEvent.change(box, { target: { value: 'needle' } })
        expect(count()).toHaveTextContent('1 of 1000+')
    }, 60_000)
})
