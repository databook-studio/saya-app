import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT, MODES } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'

const LOCKED = 'b.pdf: this document is password protected'

type Answer = { code: number; message: string } | undefined
type Block = { type: string; text?: string; resource?: { uri: string } }

/** The shell over an engine that answers each prompt with the next of `answers`, then well. */
async function mount(answers: Answer[] = [], reopened = false) {
    const setup = fakeSetup()
    const { engine } = setup
    const documents = {
        types: ['application/pdf'],
        maxBytes: 100_000,
        maxPages: 300,
        maxDocuments: 3,
    }
    engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya: { documents } } },
    }))
    const listed = [{ sessionId: 's9', cwd: '/work/notes', title: 'Old chat' }]
    engine.on('session/list', () => ({ sessions: reopened ? listed : [] }))
    engine.on('session/load', () => {
        engine.update('s9', {
            sessionUpdate: 'user_message_chunk',
            content: { type: 'text', text: 'Sum these up' },
            _meta: { saya: { messageId: 'msg-1' } },
        })
        return { modes: MODES, configOptions: [] }
    })
    const sent: string[][] = []
    let turn = 0
    engine.on('session/prompt', p => {
        const { sessionId, prompt } = p as { sessionId: string; prompt: Block[] }
        sent.push(prompt.map(b => b.resource?.uri.replace('attachment:', '') ?? b.text ?? ''))
        const answer = answers.shift()
        if (answer) throw answer
        engine.chunk(sessionId, `Reply ${++turn}`)
        return { stopReason: 'end_turn', _meta: { saya: { messageId: `msg-${turn}` } } }
    })
    const kept = { s9: { documents: [{ message: 'msg-1', names: ['a.pdf', 'b.pdf'] }] } }
    const metadata = { load: async () => (reopened ? kept : {}), save: async () => undefined }
    render(<ChatShell client={setup.client} workspace="/work/notes" host={{ metadata } as never} />)
    await waitFor(() => expect(box()).toBeEnabled())
    return { ...setup, sent }
}

const refused = (message: string, code = -32602) => ({ code, message })
const box = () => screen.getByRole('textbox', { name: 'Message' })
const pick = (...names: string[]) =>
    userEvent.upload(
        screen.getByLabelText('Choose files'),
        names.map(name => new File(['%PDF-1.7'], name, { type: 'application/pdf' }))
    )
const chips = () => screen.queryByRole('list', { name: 'Attached files' })
const waiting = (...names: string[]) =>
    waitFor(() => {
        expect(chips()).not.toBeNull()
        for (const name of names) expect(chips()).toHaveTextContent(name)
        expect(within(chips()!).getAllByRole('listitem')).toHaveLength(names.length)
    })
const FILES = ['a.pdf', 'b.pdf']

async function sendFiles() {
    await pick(...FILES)
    await waiting(...FILES)
    await userEvent.type(box(), 'Sum these up{Enter}')
}

describe('ChatShell: a refused document', () => {
    it('says what to do, offers no second try, and keeps the files however often it is sent', async () => {
        const s = await mount([undefined, refused(LOCKED), refused(LOCKED)])
        await userEvent.type(box(), 'Hello{Enter}')
        await screen.findByText('Reply 1')
        await sendFiles()
        const alert = await screen.findByRole('alert')
        expect(alert).toHaveTextContent(
            `${LOCKED}. Remove it, or attach a copy without the password.`
        )
        expect(within(alert).queryByRole('button', { name: 'Try again' })).toBeNull()
        await waiting(...FILES)
        await userEvent.type(box(), '{Enter}')
        await waitFor(() => expect(s.sent).toHaveLength(3))
        await waiting(...FILES)
        expect(box()).toHaveValue('Sum these up')
        await userEvent.click(screen.getByRole('button', { name: 'Remove b.pdf' }))
        await userEvent.type(box(), '{Enter}')
        await waitFor(() => expect(s.sent.at(-1)).toEqual(['Sum these up', 'a.pdf']))
    })

    it('offers a second try, with the files, where one can help', async () => {
        const s = await mount([refused('b.pdf: this document took too long to read')])
        await sendFiles()
        await waiting(...FILES)
        await userEvent.click(await screen.findByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(s.sent[1]).toEqual(['Sum these up', ...FILES]))
        await screen.findByText('Reply 1')
        expect(chips()).toBeNull()
    })
})

describe('ChatShell: a message sent once more', () => {
    it('takes its files along after a failure, whatever was typed since', async () => {
        const s = await mount([refused('The provider is busy.', -32603)])
        await sendFiles()
        await screen.findByRole('button', { name: 'Try again' })
        await userEvent.clear(box())
        await userEvent.type(box(), 'Another question')
        await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
        await waitFor(() => expect(s.sent[1]).toEqual(['Sum these up', ...FILES]))
        await screen.findByText('Reply 1')
        expect(box()).toHaveValue('Another question')
        expect(chips()).toBeNull()
    })

    it('brings the files back for editing', async () => {
        const s = await mount()
        await sendFiles()
        await screen.findByText('Reply 1')
        expect(chips()).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Edit and resend' }))
        await waiting(...FILES)
        expect(box()).toHaveValue('Sum these up')
        await userEvent.type(box(), ' in short{Enter}')
        await waitFor(() => expect(s.sent[1]).toEqual(['Sum these up in short', ...FILES]))
    })

    it('names the file there is no more room for', async () => {
        await mount()
        await sendFiles()
        await screen.findByText('Reply 1')
        await pick('c.pdf', 'd.pdf')
        await waiting('c.pdf', 'd.pdf')
        await userEvent.click(screen.getByRole('button', { name: 'Edit and resend' }))
        await waiting('a.pdf', 'b.pdf', 'c.pdf')
        expect(
            screen.getByText('d.pdf was not attached: 3 documents at most in one message.')
        ).toBeVisible()
    })

    it('sends them again with Retry', async () => {
        const s = await mount()
        await sendFiles()
        await screen.findByText('Reply 1')
        await userEvent.click(screen.getByRole('button', { name: 'Retry' }))
        await waitFor(() => expect(s.sent[1]).toEqual(['Sum these up', ...FILES]))
    })

    it('says in a reopened chat which files must be attached again', async () => {
        const s = await mount([], true)
        await userEvent.click((await screen.findAllByRole('button', { name: /Old chat/ }))[0]!)
        await screen.findByRole('list', { name: 'Documents in this message' })
        await userEvent.click(screen.getByRole('button', { name: 'Edit and resend' }))
        expect(
            await screen.findByText(
                'a.pdf and b.pdf are no longer in the app. Attach them again before you send.'
            )
        ).toHaveAttribute('role', 'status')
        expect(box()).toHaveValue('Sum these up')
        expect(s.sent).toHaveLength(0)
    })
})
