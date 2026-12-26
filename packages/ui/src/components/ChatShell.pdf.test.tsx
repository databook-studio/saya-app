import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, MODES, SILENT } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const documents = {
    types: ['application/pdf'],
    maxBytes: 100_000,
    maxPages: 300,
    maxDocuments: 2,
}

const READ = {
    name: 'report.pdf',
    unit: 'page',
    pages: 40,
    firstPage: 1,
    lastPage: 9,
    notes: [],
}

type Said = { type: string; text?: string; resource?: Record<string, string> }

async function mount(
    over: {
        stated?: boolean
        maxRequestBytes?: number
        host?: Partial<ChatHost>
        listed?: unknown[]
    } = {}
) {
    const setup = fakeSetup()
    const { engine } = setup
    const saya = {
        ...(over.stated === false ? {} : { documents }),
        ...(over.maxRequestBytes ? { maxRequestBytes: over.maxRequestBytes } : {}),
    }
    engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya } },
    }))
    engine.on('session/list', () => ({ sessions: over.listed ?? [] }))
    const prompts: Said[][] = []
    engine.on('session/prompt', params => {
        prompts.push((params as { prompt: Said[] }).prompt)
        return {
            stopReason: 'end_turn',
            _meta: {
                saya: {
                    messageId: 'msg-1',
                    documents: [{ name: 'report.pdf', pages: 40, firstPage: 1, lastPage: 9 }],
                },
            },
        }
    })
    const host: ChatHost = { openExternal: vi.fn(), ...over.host }
    render(<ChatShell client={setup.client} workspace="/work/notes" host={host} />)
    await waitFor(() => expect(box()).toBeEnabled())
    return { ...setup, prompts }
}

const box = () => screen.getByRole('textbox', { name: 'Message' })
const pdf = (name = 'report.pdf', bytes = '%PDF-1.7 hello') =>
    new File([bytes], name, { type: 'application/pdf' })
const pick = (...files: File[]) => userEvent.upload(screen.getByLabelText('Choose files'), files)
const chips = () => screen.findByRole('list', { name: 'Attached files' })
const sendIt = () => userEvent.type(box(), 'what does it say?{Enter}')

describe('ChatShell: PDFs', () => {
    it('keeps refusing them when the engine does not take documents', async () => {
        const s = await mount({ stated: false })
        await pick(pdf())
        expect(await screen.findByText(/cannot/)).toBeInTheDocument()
        expect(screen.queryByRole('list', { name: 'Attached files' })).toBeNull()
        expect(s.prompts).toHaveLength(0)
    })

    it('sends the whole file and then says which pages went to the model', async () => {
        const s = await mount()
        await pick(pdf())
        expect(await chips()).toHaveTextContent('report.pdf1 KB')
        expect(screen.getByText(/text of a document is sent to your model provider/)).toBeVisible()
        await sendIt()
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        expect(s.prompts[0]).toEqual([
            { type: 'text', text: 'what does it say?' },
            {
                type: 'resource',
                resource: {
                    uri: 'attachment:report.pdf',
                    mimeType: 'application/pdf',
                    blob: btoa('%PDF-1.7 hello'),
                },
            },
        ])
        const shown = await screen.findByRole('list', { name: 'Documents in this message' })
        await waitFor(() =>
            expect(shown).toHaveTextContent('40 pages · only pages 1-9 were sent to the model')
        )
        expect(screen.queryByRole('list', { name: 'Attached files' })).toBeNull()
    })

    it('saves the names that went with a message, never the file', async () => {
        const save = vi.fn(async (_value: unknown) => undefined)
        await mount({ host: { metadata: { load: async () => ({}), save } } })
        await pick(pdf())
        await chips()
        await sendIt()
        await waitFor(() =>
            expect(save).toHaveBeenLastCalledWith({
                s1: { documents: [{ message: 'msg-1', names: ['report.pdf'], read: [READ] }] },
            })
        )
        expect(JSON.stringify(save.mock.calls)).not.toContain(btoa('%PDF-1.7 hello'))
    })

    it('shows a refusal in the engine’s words and gives the message back', async () => {
        const s = await mount()
        s.engine.on('session/prompt', () => SILENT)
        await pick(pdf())
        await chips()
        await sendIt()
        await waitFor(() => expect(s.engine.count('session/prompt')).toBe(1))
        const frame = s.engine.received.find(f => f.method === 'session/prompt')!
        const message = 'report.pdf: this PDF is password protected'
        s.engine.send({ id: frame.id, error: { code: -32602, message } })
        expect(await screen.findByText(new RegExp(`^${message}\\. Remove it`))).toBeVisible()
        expect(await chips()).toHaveTextContent('report.pdf')
        expect(box()).toHaveValue('what does it say?')
    })

    it('says before sending that a file is too large, or one too many', async () => {
        const s = await mount()
        await pick(pdf('big.pdf', `%PDF-${'x'.repeat(100_000)}`))
        expect(
            await screen.findByText('big.pdf is too large to attach (over 98 KB).')
        ).toBeVisible()
        await pick(pdf('a.pdf'), pdf('b.pdf'), pdf('c.pdf'))
        expect(
            await screen.findByText('c.pdf was not attached: 2 documents at most in one message.')
        ).toBeVisible()
        expect(s.prompts).toHaveLength(0)
    })

    it('counts a file against what the engine reads in one message', async () => {
        const s = await mount({ maxRequestBytes: 60_000 })
        await pick(pdf('long.pdf', `%PDF-${'x'.repeat(50_000)}`))
        expect(await screen.findByText(/long\.pdf does not fit in one message/)).toBeVisible()
        expect(screen.queryByRole('list', { name: 'Attached files' })).toBeNull()
        expect(s.prompts).toHaveLength(0)
    })

    it('asks the host for the whole of a dropped PDF, and attaches it', async () => {
        let drop: (at: { paths: string[]; x: number; y: number }) => void = () => undefined
        const resolveDropped = vi.fn(async () => ({
            inside: [],
            outside: 0,
            files: [{ name: 'in.pdf', size: 5, head: [37, 80, 68, 70, 45], data: btoa('%PDF-') }],
        }))
        await mount({
            host: {
                onFilesDropped: handler => {
                    drop = handler
                    return () => undefined
                },
                resolveDropped,
            },
        })
        drop({ paths: ['/work/notes/in.pdf'], x: 0, y: 0 })
        expect(await chips()).toHaveTextContent('in.pdf')
        expect(resolveDropped).toHaveBeenCalledWith('/work/notes', ['/work/notes/in.pdf'], {
            maxBytes: 100_000,
            endings: ['pdf'],
        })
    })

    it('counts pictures with the file, and says so before sending', async () => {
        const s = await mount({ maxRequestBytes: 120_000 })
        const png = new File([new Uint8Array(40_000)], 'shot.png', { type: 'image/png' })
        await pick(png)
        await screen.findByRole('list', { name: 'Attachments' })
        await pick(pdf('long.pdf', `%PDF-${'x'.repeat(45_000)}`))
        await chips()
        await userEvent.type(box(), 'what does it say?')
        // Sending is held while the picture is being made smaller, so Enter is offered again.
        await waitFor(async () => {
            await userEvent.type(box(), '{Enter}')
            expect(
                screen.getByText(
                    'This message is too large to send. Remove a picture, a document or some text.'
                )
            ).toBeVisible()
        })
        expect(s.prompts).toHaveLength(0)
    })

    it('says a reopened chat no longer has the document, and offers to attach it again', async () => {
        const remembered = { s9: { documents: [{ message: 'msg-1', names: ['report.pdf'] }] } }
        const s = await mount({
            host: { metadata: { load: async () => remembered, save: async () => undefined } },
            listed: [{ sessionId: 's9', cwd: '/work/notes', title: 'Old chat' }],
        })
        s.engine.on('session/load', () => {
            s.engine.update('s9', {
                sessionUpdate: 'user_message_chunk',
                content: { type: 'text', text: 'what does it say?' },
                _meta: { saya: { messageId: 'msg-1' } },
            })
            return { modes: MODES, configOptions: [] }
        })
        await userEvent.click((await screen.findAllByRole('button', { name: /Old chat/ }))[0]!)
        const note = await screen.findByText(/no longer has this document/)
        const again = within(note.closest('div')!).getByRole('button', { name: 'Attach again' })
        await userEvent.click(again)
        await userEvent.upload(screen.getByLabelText('Choose a document'), pdf())
        expect(await chips()).toHaveTextContent('report.pdf')
    })
})
