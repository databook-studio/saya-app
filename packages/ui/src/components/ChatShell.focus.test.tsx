import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'

const box = () => screen.getByRole('textbox', { name: 'Message' })

async function mount() {
    const setup = fakeSetup()
    setup.engine.on('session/prompt', () => SILENT)
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    await waitFor(() => expect(box()).toBeEnabled())
    await userEvent.type(box(), 'go{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    return setup
}

describe('where the focus goes', () => {
    it.each(['Allow once', 'Reject'])('returns to the message box after %s', async name => {
        const { engine } = await mount()
        await act(async () => {
            engine.send({
                id: 'p1',
                method: 'session/request_permission',
                params: {
                    sessionId: 's1',
                    toolCall: { toolCallId: 't', title: 'Run ls', kind: 'execute' },
                    options: [
                        { optionId: 'a', name: 'Allow once', kind: 'allow_once' },
                        { optionId: 'r', name: 'Reject', kind: 'reject_once' },
                    ],
                },
            })
        })
        const card = await screen.findByRole('alertdialog')
        await userEvent.click(within(card).getByRole('button', { name }))
        await waitFor(() => expect(box()).toHaveFocus())
    })

    it('goes to the message box after a folder of the New chat menu', async () => {
        await mount()
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'notes' }))
        await waitFor(() => expect(box()).toHaveFocus())
        await userEvent.keyboard('Next')
        expect(box()).toHaveValue('Next')
    })

    it('returns to the message box after Enter on "New chat in" a folder', async () => {
        await mount()
        const again = await screen.findByRole('button', { name: 'New chat in notes' })
        again.focus()
        await userEvent.keyboard('{Enter}')
        await waitFor(() => expect(box()).toHaveFocus())
    })
})
