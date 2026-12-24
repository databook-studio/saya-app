import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

type Setup = ReturnType<typeof fakeSetup>

async function mount(host: ChatHost = { openExternal: vi.fn() }) {
    const setup = fakeSetup({ questions: true })
    setup.engine.on('session/prompt', () => SILENT)
    render(<ChatShell client={setup.client} workspace="/work/notes" host={host} />)
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
    await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'pick one{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    return setup
}

const askFrame = {
    id: 'q1',
    method: '_saya/askUser',
    params: {
        sessionId: 's1',
        question: 'Which color?',
        options: [
            { label: 'Blue', description: 'calm' },
            { label: 'Red', description: '' },
        ],
        allowFreeText: true,
    },
}
const answerOf = (setup: Setup, id: string) =>
    setup.engine.received.find(f => f.id === id && !('method' in f))

describe('ChatShell: a question from the agent', () => {
    it('shows a card in the transcript and sends the chosen option back', async () => {
        const setup = await mount()
        setup.engine.send(askFrame)
        const card = await screen.findByRole('group', { name: 'Question from the agent' })
        expect(card.closest('[role="log"]')).not.toBeNull()
        await userEvent.click(within(card).getByRole('button', { name: /Blue/ }))
        await waitFor(() => expect(answerOf(setup, 'q1')?.result).toEqual({ answer: 'Blue' }))
        await waitFor(() => expect(screen.queryByRole('group', { name: /Question/ })).toBeNull())
    })

    it('sends free text, and Skip as cancelled', async () => {
        const setup = await mount()
        setup.engine.send(askFrame)
        await userEvent.type(
            await screen.findByRole('textbox', { name: 'Your own answer' }),
            'teal{Enter}'
        )
        await waitFor(() => expect(answerOf(setup, 'q1')?.result).toEqual({ answer: 'teal' }))
        setup.engine.send({ ...askFrame, id: 'q2' })
        await userEvent.click(await screen.findByRole('button', { name: 'Skip' }))
        await waitFor(() => expect(answerOf(setup, 'q2')?.result).toEqual({ cancelled: true }))
    })

    it('flags a chat out of view, notifies once, and still waits for the answer', async () => {
        const notify = vi.fn()
        const setBadge = vi.fn()
        const setup = await mount({ openExternal: vi.fn(), notify, setBadge })
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'notes' }))
        setup.engine.send(askFrame)
        await waitFor(() => expect(notify).toHaveBeenCalledTimes(1))
        expect(notify.mock.calls[0]![0]).toMatchObject({ body: 'notes · Has a question for you' })
        expect(notify.mock.calls[0]![0].body).not.toContain('Which color')
        expect(setBadge).toHaveBeenLastCalledWith(1)
        expect(screen.getByRole('img', { name: 'Needs you' })).toBeInTheDocument()
        expect(answerOf(setup, 'q1')).toBeUndefined()
        await userEvent.click(screen.getByRole('button', { name: /^pick one/ }))
        expect(
            await screen.findByRole('group', { name: 'Question from the agent' })
        ).toBeInTheDocument()
    })
})

describe('ChatShell: plan approval', () => {
    const planFrame = {
        id: 'p1',
        method: 'session/request_permission',
        params: {
            sessionId: 's1',
            toolCall: {
                toolCallId: 'plan',
                title: 'Approve plan',
                kind: 'switch_mode',
                status: 'pending',
                content: [{ type: 'content', content: { type: 'text', text: '1. add the table' } }],
            },
            options: [
                { optionId: 'approve_plan', name: 'Approve plan', kind: 'allow_once' },
                { optionId: 'keep_planning', name: 'Keep planning', kind: 'reject_once' },
            ],
        },
    }

    it('renders the plan card instead of the approval row, and approves on click', async () => {
        const setup = await mount()
        setup.engine.send(planFrame)
        const card = await screen.findByRole('alertdialog', { name: 'Plan ready' })
        expect(screen.queryByRole('alertdialog', { name: 'Approval needed' })).toBeNull()
        expect(within(card).getByText(/add the table/)).toBeInTheDocument()
        await userEvent.click(within(card).getByRole('button', { name: 'Approve plan' }))
        await waitFor(() =>
            expect(answerOf(setup, 'p1')?.result).toEqual({
                outcome: { outcome: 'selected', optionId: 'approve_plan' },
            })
        )
    })

    it('Keep planning answers with the keep option', async () => {
        const setup = await mount()
        setup.engine.send(planFrame)
        await userEvent.click(await screen.findByRole('button', { name: 'Keep planning' }))
        await waitFor(() =>
            expect(answerOf(setup, 'p1')?.result).toEqual({
                outcome: { outcome: 'selected', optionId: 'keep_planning' },
            })
        )
    })
})
