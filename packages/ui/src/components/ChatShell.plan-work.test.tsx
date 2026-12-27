import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'

const planRequest = {
    id: 'p1',
    method: 'session/request_permission',
    params: {
        sessionId: 's1',
        toolCall: {
            toolCallId: 'plan',
            title: 'Approve plan',
            kind: 'switch_mode',
            status: 'pending',
            content: [{ type: 'content', content: { type: 'text', text: '1. Do it' } }],
        },
        options: [
            { optionId: 'approve_plan', name: 'Approve plan', kind: 'allow_once' },
            { optionId: 'keep_planning', name: 'Keep planning', kind: 'reject_once' },
        ],
    },
}

/** A chat in which the plan is on screen. `carries`: the engine does the work itself. */
async function planned(carries: boolean, typed = '') {
    const setup = fakeSetup()
    const { engine } = setup
    engine.on('session/prompt', () => SILENT)
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    const box = () => screen.getByRole('textbox', { name: 'Message' })
    await waitFor(() => expect(box()).toBeEnabled())
    await userEvent.type(box(), 'plan it{Enter}')
    await waitFor(() => expect(engine.count('session/prompt')).toBe(1))
    await act(async () => {
        engine.update('s1', {
            sessionUpdate: 'available_commands_update',
            availableCommands: [
                {
                    name: 'review',
                    description: 'd',
                    ...(carries ? { _meta: { saya: { needs: 'git' } } } : {}),
                },
            ],
        })
        engine.chunk('s1', '1. Do it')
        engine.send(planRequest)
    })
    if (typed) await userEvent.type(box(), typed)
    const card = await screen.findByRole('alertdialog', { name: 'Plan ready' })
    const prompt = engine.received.find(f => f.method === 'session/prompt')!
    const approve = () =>
        userEvent.click(within(card).getByRole('button', { name: 'Approve plan' }))
    const end = async () =>
        act(async () => {
            const result = { stopReason: 'end_turn', _meta: { saya: { messageId: 'msg-2' } } }
            engine.send({ id: prompt.id, result })
        })
    return { ...setup, box, card, approve, end }
}

const log = () => screen.getByRole('log')

describe('approving a plan the engine carries out', () => {
    it('shows it as the person’s action, with one running turn that Stop cancels', async () => {
        const s = await planned(true)
        expect(s.card).toHaveTextContent('the agent carries it out now')
        await s.approve()
        expect(within(log()).getByText('Plan approved')).toBeVisible()
        expect(s.box()).toHaveValue('')
        await act(async () => {
            s.engine.chunk('s1', '\n\n')
            s.engine.chunk('s1', 'Doing it.')
        })
        expect(screen.getByRole('button', { name: 'Stop' })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Stop' }))
        await waitFor(() => expect(s.engine.count('session/cancel')).toBe(1))
        await s.end()
        expect(screen.queryByRole('button', { name: 'Stop' })).toBeNull()
        expect(within(log()).getAllByText('Plan approved')).toHaveLength(1)
    })

    it('says nothing of the sort when the person keeps planning', async () => {
        const s = await planned(true)
        await userEvent.click(within(s.card).getByRole('button', { name: 'Keep planning' }))
        expect(within(log()).queryByText('Plan approved')).toBeNull()
    })
})

describe('approving a plan the engine leaves to the person (0.5.11)', () => {
    it('promises nothing and puts "Go ahead" in the box, unsent', async () => {
        const s = await planned(false)
        expect(s.card).toHaveTextContent('Then send "Go ahead" to start.')
        expect(s.card).not.toHaveTextContent('carries it out now')
        await s.approve()
        await s.end()
        expect(s.box()).toHaveValue('Go ahead')
        expect(s.box()).toHaveFocus()
        expect(s.engine.count('session/prompt')).toBe(1)
        expect(within(log()).queryByText('Plan approved')).toBeNull()
    })

    it('leaves what the person had typed alone', async () => {
        const s = await planned(false, 'also tidy up')
        await s.approve()
        expect(s.box()).toHaveValue('also tidy up')
    })
})
