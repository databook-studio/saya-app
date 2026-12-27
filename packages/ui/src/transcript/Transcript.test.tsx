import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { sessionReducer, type SessionAction } from '../state/reducer'
import { emptySession, pushItem } from '../state/session-view'
import { Transcript } from './Transcript'

const build = (...actions: SessionAction[]) =>
    actions.reduce(sessionReducer, emptySession('s1', '/w'))
const chunk = (text: string): SessionAction => ({
    type: 'update',
    update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } },
})

describe('Transcript', () => {
    it('is a labelled log, with a hint when empty', () => {
        render(<Transcript session={build()} onOpenLink={vi.fn()} />)
        expect(screen.getByRole('log', { name: 'Conversation' })).toHaveAttribute(
            'aria-live',
            'polite'
        )
        expect(screen.getByText(/Ask a question/)).toBeInTheDocument()
    })

    it('renders without a session', () => {
        render(<Transcript session={undefined} onOpenLink={vi.fn()} />)
        expect(screen.getByRole('log')).toBeInTheDocument()
    })

    it('renders each kind of entry', () => {
        const session = build(
            { type: 'prompt_sent', text: 'hello <b>there</b>' },
            {
                type: 'update',
                update: {
                    sessionUpdate: 'agent_thought_chunk',
                    content: { type: 'text', text: 'pondering' },
                },
            },
            {
                type: 'update',
                update: {
                    sessionUpdate: 'tool_call',
                    toolCallId: 't1',
                    title: 'Read a.md',
                    kind: 'read',
                    status: 'completed',
                },
            },
            chunk('The **answer**'),
            { type: 'prompt_failed', text: 'hello', message: 'provider refused' }
        )
        const { container } = render(<Transcript session={session} onOpenLink={vi.fn()} />)
        expect(screen.getByText('hello <b>there</b>')).toBeInTheDocument()
        expect(container.querySelector('b')).toBeNull()
        expect(screen.getByText('Thinking')).toBeInTheDocument()
        expect(screen.getByRole('article', { name: 'Tool call: Read a.md' })).toBeInTheDocument()
        expect(screen.getByText('answer').tagName).toBe('STRONG')
        expect(screen.getByRole('alert')).toHaveTextContent('Provider refused')
    })

    it('says working while a turn runs, and stopping while it is cancelled', () => {
        const running = build({ type: 'prompt_sent', text: 'x' })
        const { rerender } = render(<Transcript session={running} onOpenLink={vi.fn()} />)
        expect(screen.getByRole('status')).toHaveTextContent('Working')
        rerender(
            <Transcript
                session={sessionReducer(running, { type: 'cancel_requested' })}
                onOpenLink={vi.fn()}
            />
        )
        expect(screen.getByRole('status')).toHaveTextContent('Stopping')
    })

    it('offers a jump to the latest once the reader scrolls up, and follows again after', () => {
        render(<Transcript session={build(chunk('a'))} onOpenLink={vi.fn()} />)
        const log = screen.getByRole('log')
        Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 1000 })
        Object.defineProperty(log, 'clientHeight', { configurable: true, value: 300 })
        log.scrollTop = 100
        fireEvent.scroll(log)
        const jump = screen.getByRole('button', { name: 'Jump to latest' })
        fireEvent.click(jump)
        expect(log.scrollTop).toBe(1000)
        expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull()
    })

    it('does not pull the reader down while they are reading earlier text', () => {
        const { rerender } = render(<Transcript session={build(chunk('a'))} onOpenLink={vi.fn()} />)
        const log = screen.getByRole('log')
        Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 1000 })
        Object.defineProperty(log, 'clientHeight', { configurable: true, value: 300 })
        log.scrollTop = 50
        fireEvent.scroll(log)
        rerender(<Transcript session={build(chunk('a'), chunk('b'))} onOpenLink={vi.fn()} />)
        expect(log.scrollTop).toBe(50)
    })

    it('goes to a message you send, also when you were reading above it', () => {
        const { rerender } = render(<Transcript session={build(chunk('a'))} onOpenLink={vi.fn()} />)
        const log = screen.getByRole('log')
        Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 1000 })
        Object.defineProperty(log, 'clientHeight', { configurable: true, value: 300 })
        log.scrollTop = 50
        fireEvent.scroll(log)
        const sent = build(chunk('a'), { type: 'prompt_sent', text: 'next' })
        rerender(<Transcript session={sent} onOpenLink={vi.fn()} />)
        expect(log.scrollTop).toBe(1000)
        expect(screen.queryByRole('button', { name: 'Jump to latest' })).toBeNull()
        // Scrolling up during the reply still holds the reader there.
        log.scrollTop = 80
        fireEvent.scroll(log)
        rerender(<Transcript session={sessionReducer(sent, chunk('reply'))} onOpenLink={vi.fn()} />)
        expect(log.scrollTop).toBe(80)
    })
})

describe('Transcript: cards and empty state', () => {
    it('greets an empty chat with the folder, and without one', () => {
        const { rerender } = render(
            <Transcript session={undefined} folder="/work/notes" onOpenLink={vi.fn()} />
        )
        expect(screen.getByText('What should we work on?')).toBeInTheDocument()
        expect(screen.getByText('Ask a question or give SAYA a task in notes.')).toBeInTheDocument()
        rerender(<Transcript session={undefined} onOpenLink={vi.fn()} />)
        expect(screen.getByText('Ask a question or give SAYA a task to begin.')).toBeInTheDocument()
    })

    it('shows a stop notice as a card the user can dismiss', async () => {
        let view = emptySession('s')
        view = pushItem(view, { kind: 'notice', level: 'info', text: 'Stopped.' })
        render(<Transcript session={view} onOpenLink={vi.fn()} />)
        expect(screen.getByText('Stopped.')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
        expect(screen.queryByText('Stopped.')).toBeNull()
    })

    it('announces an error notice as an alert', () => {
        const view = pushItem(emptySession('s'), {
            kind: 'notice',
            level: 'error',
            text: 'Provider refused.',
        })
        render(<Transcript session={view} onOpenLink={vi.fn()} />)
        expect(screen.getByRole('alert')).toHaveTextContent('Provider refused.')
    })

    it('renders the approval slot after the last row', () => {
        const view = pushItem(emptySession('s'), { kind: 'agent', text: 'Hello' })
        render(
            <Transcript session={view} onOpenLink={vi.fn()}>
                <p>approval slot</p>
            </Transcript>
        )
        const log = screen.getByRole('log')
        expect(log.textContent?.indexOf('Hello')).toBeLessThan(
            log.textContent!.indexOf('approval slot')
        )
    })

    it('lists the attached images under a prompt', () => {
        const view = pushItem(emptySession('s'), {
            kind: 'user',
            text: 'what is this',
            origin: 'local',
            images: ['a.png', 'b.png'],
        })
        render(<Transcript session={view} onOpenLink={vi.fn()} />)
        expect(screen.getByText('Attached: a.png, b.png')).toBeInTheDocument()
    })
})
