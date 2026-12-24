import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { liveMessage, message, mountTeam, V1, V2, worker } from './harness'

const two = [worker(), worker({ id: 'c2', label: 'docs', allowWrite: false })]

async function open(messages: Record<string, unknown>[] = [], workers = two) {
    const ctx = await mountTeam(V2, workers, messages)
    await userEvent.click(await screen.findByRole('button', { name: /^Team/ }))
    return ctx
}
const messagesTab = () => screen.findByRole('tab', { name: /^Messages/ })
const timeline = () => screen.getByRole('log', { name: 'Team messages' })

describe('Team panel: the Messages tab', () => {
    it('has no Messages tab before version 2', async () => {
        await mountTeam(V1, two)
        await userEvent.click(await screen.findByRole('button', { name: /^Team/ }))
        await screen.findByRole('listitem', { name: 'backend' })
        expect(screen.queryByRole('tab')).toBeNull()
    })

    it('shows lead, worker, peer and user messages with names, newest last', async () => {
        await open([
            message('1', 'lead', 'c1', 'build the api'),
            message('2', 'c1', 'c2', 'which docs format?'),
            message('3', 'c1', 'lead', 'api is done'),
            message('4', 'user', 'c1', 'add tests'),
        ])
        await userEvent.click(await messagesTab())
        const items = within(timeline()).getAllByRole('listitem')
        expect(items.map(i => i.getAttribute('data-kind'))).toEqual([
            'lead',
            'peer',
            'worker',
            'user',
        ])
        expect(items[0]).toHaveTextContent('Lead → backend')
        expect(items[1]).toHaveTextContent('backend → docs')
        expect(items[2]).toHaveTextContent('backend → Lead')
        expect(items[3]).toHaveTextContent('You → backend')
        expect(items[3]).toHaveTextContent('add tests')
    })

    it('adds a live message', async () => {
        const { engine } = await open()
        await userEvent.click(await messagesTab())
        expect(screen.getByText('No messages yet.')).toBeInTheDocument()
        act(() => engine.update('s1', liveMessage(message('1', 'c2', 'c1', 'ping'))))
        expect(await within(timeline()).findByText('ping')).toBeInTheDocument()
    })

    it('shows an unread count on the card of a worker who wrote, and clears it when read', async () => {
        const { engine } = await open([
            message('1', 'c1', 'lead', 'a'),
            message('2', 'c1', 'lead', 'b'),
        ])
        const card = await screen.findByRole('listitem', { name: 'backend' })
        await waitFor(() => expect(within(card).getByText('2 unread')).toBeInTheDocument())
        expect(
            within(screen.getByRole('listitem', { name: 'docs' })).queryByText(/unread/)
        ).toBeNull()
        await userEvent.click(await messagesTab())
        await userEvent.click(screen.getByRole('tab', { name: 'Workers' }))
        expect(
            within(await screen.findByRole('listitem', { name: 'backend' })).queryByText(/unread/)
        ).toBeNull()
        act(() => engine.update('s1', liveMessage(message('3', 'c1', 'c2', 'c'))))
        const back = await screen.findByRole('listitem', { name: 'backend' })
        expect(await within(back).findByText('1 unread')).toBeInTheDocument()
    })
})

describe('Team panel: the person writes from a card', () => {
    it('shows the message as pending at once and settles it on the engine update', async () => {
        const { engine } = await open()
        engine.on('_saya/team/send', () => ({ queued: true }))
        await userEvent.type(
            screen.getByRole('textbox', { name: 'Message to backend' }),
            'hello{Enter}'
        )
        await userEvent.click(await messagesTab())
        const pending = within(timeline()).getByText('hello').closest('li')
        expect(pending).toHaveAttribute('data-pending', 'true')
        expect(pending).toHaveTextContent('Sending')
        act(() => engine.update('s1', liveMessage(message('1', 'user', 'c1', 'hello'))))
        await waitFor(() => expect(within(timeline()).getAllByRole('listitem')).toHaveLength(1))
        expect(within(timeline()).getByRole('listitem')).not.toHaveAttribute('data-pending')
    })

    it('shows the refusal sentence in the timeline', async () => {
        const { engine } = await open()
        engine.on('_saya/team/send', () => {
            throw { code: -32002, message: 'That worker has finished.' }
        })
        await userEvent.type(
            screen.getByRole('textbox', { name: 'Message to backend' }),
            'late{Enter}'
        )
        await userEvent.click(await messagesTab())
        const item = within(timeline()).getByText('late').closest('li')
        expect(item).toHaveTextContent('Not sent: That worker has finished.')
    })
})

describe('Team panel: scrolling', () => {
    const geometry = (el: HTMLElement, top: number) => {
        Object.defineProperty(el, 'scrollHeight', { value: 1000, configurable: true })
        Object.defineProperty(el, 'clientHeight', { value: 200, configurable: true })
        Object.defineProperty(el, 'scrollTop', { value: top, writable: true, configurable: true })
    }

    it('follows new messages unless the person scrolled up', async () => {
        const { engine } = await open([message('1', 'lead', 'c1')])
        await userEvent.click(await messagesTab())
        const log = timeline()
        geometry(log, 800)
        fireEvent.scroll(log)
        act(() => engine.update('s1', liveMessage(message('2', 'c1', 'lead'))))
        await waitFor(() => expect(within(log).getAllByRole('listitem')).toHaveLength(2))
        expect(log.scrollTop).toBe(1000)
        log.scrollTop = 100
        fireEvent.scroll(log)
        act(() => engine.update('s1', liveMessage(message('3', 'c1', 'lead'))))
        await waitFor(() => expect(within(log).getAllByRole('listitem')).toHaveLength(3))
        expect(log.scrollTop).toBe(100)
    })
})
