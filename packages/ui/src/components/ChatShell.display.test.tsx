import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { SILENT } from '../../test/fake-engine'
import { box, engine, mount, sidebar } from '../../test/no-folder-shell'

const PLAN = '## Plan\n\n1. Read the notes\n2. Write the summary'
const about = {
    info: async () => ({ appVersion: '9.8.7', engineVersion: '0.5.11', build: 'release' as const }),
}

async function asking(toolCall: object, options: object[], said?: string) {
    const setup = engine()
    setup.engine.on('session/prompt', () => SILENT)
    await mount(setup, { about })
    await userEvent.type(await box(), 'go{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    await act(async () => {
        if (said) setup.engine.chunk('s1', said)
    })
    await act(async () => {
        setup.engine.send({
            id: 'p',
            method: 'session/request_permission',
            params: { sessionId: 's1', toolCall, options },
        })
    })
    return setup
}
const once = { optionId: 'a', name: 'Allow once', kind: 'allow_once' }
const planOptions = [
    { optionId: 'approve_plan', name: 'Approve plan', kind: 'allow_once' },
    { optionId: 'keep_planning', name: 'Keep planning', kind: 'reject_once' },
]
const planCall = {
    toolCallId: 'plan',
    title: 'Approve plan',
    kind: 'switch_mode',
    content: [{ type: 'content', content: { type: 'text', text: PLAN } }],
}

describe('what the shell shows', () => {
    it('says what a request does in plain words, and that it waits for the person', async () => {
        await asking({ toolCallId: 't', title: 'Write a.md', kind: 'edit' }, [once])
        const card = within(await screen.findByRole('alertdialog'))
        expect(card.getByText('Changes a file')).toBeInTheDocument()
        expect(card.queryByText('edit')).toBeNull()
        expect(screen.getByText('Waiting for you')).toBeInTheDocument()
        expect(screen.queryByText('Working')).toBeNull()
    })

    it('shows a plan once when it is the answer just above', async () => {
        await asking(planCall, planOptions, PLAN)
        await screen.findByRole('button', { name: 'Approve plan' })
        expect(screen.getAllByText('Read the notes')).toHaveLength(1)
    })

    it('shows the plan in the card when the answer above is not it', async () => {
        await asking(planCall, planOptions, 'Here is what I would do.')
        const card = within(await screen.findByRole('alertdialog'))
        expect(card.getByText('Read the notes')).toBeInTheDocument()
    })

    it('shows the app’s version in the sidebar, not the engine’s', async () => {
        await mount(engine(), { about })
        expect(await within(sidebar()).findByText(/9\.8\.7/)).toBeInTheDocument()
        expect(within(sidebar()).queryByText(/0\.5\.11/)).toBeNull()
    })

    it('sizes the mode picker to the chosen mode', async () => {
        await mount(engine())
        const select = await screen.findByRole('combobox', { name: 'Mode' })
        const sizer = select.parentElement!.querySelector('.saya-picker-sizer')
        expect(sizer).toHaveTextContent(/^Ask$/)
        expect(sizer).toHaveAttribute('aria-hidden', 'true')
    })
})
