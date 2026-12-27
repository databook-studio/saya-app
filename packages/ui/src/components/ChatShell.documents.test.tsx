import { DOCUMENT_FORMS } from '@saya/acp-client'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { fakeSetup, INIT, MODES } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const type = (ending: string) => DOCUMENT_FORMS.find(form => form.ending === ending)!.type

/** The shell over an engine that reads all four kinds and answers with `read`. */
async function mount(read: unknown[] = [], host: Partial<ChatHost> = {}, listed: unknown[] = []) {
    const setup = fakeSetup()
    const { engine } = setup
    const documents = {
        types: ['pdf', 'docx', 'xlsx', 'pptx'].map(type),
        maxBytes: 100_000,
        maxPages: 300,
        maxDocuments: 4,
    }
    const _meta = { saya: { documents } }
    engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: { ...INIT.agentCapabilities, _meta },
    }))
    engine.on('session/list', () => ({ sessions: listed }))
    const sent: { type: string; resource?: { mimeType: string } }[][] = []
    engine.on('session/prompt', params => {
        sent.push((params as { prompt: (typeof sent)[number] }).prompt)
        return {
            stopReason: 'end_turn',
            _meta: { saya: { messageId: 'msg-1', documents: read } },
        }
    })
    render(<ChatShell client={setup.client} workspace="/work/notes" host={host as ChatHost} />)
    await waitFor(() => expect(box()).toBeEnabled())
    return { ...setup, sent }
}

const box = () => screen.getByRole('textbox', { name: 'Message' })
const file = (name: string, bytes = 'x', stated = '') => new File([bytes], name, { type: stated })
const pick = (...files: File[]) => userEvent.upload(screen.getByLabelText('Choose files'), files)
const chips = () => screen.findByRole('list', { name: 'Attached files' })
const sendIt = () => userEvent.type(box(), 'what does it say?{Enter}')
const shown = () => screen.findByRole('list', { name: 'Documents in this message' })

describe('ChatShell: Word, Excel and PowerPoint', () => {
    it('sends each picked or pasted one as its own type', async () => {
        const s = await mount()
        await pick(file('letter.docx'), file('budget', 'x', type('xlsx')))
        await waitFor(async () => expect(await chips()).toHaveTextContent('budget'))
        fireEvent.paste(box(), { clipboardData: { files: [file('talk.PPTX')], getData: () => '' } })
        await waitFor(async () => expect(await chips()).toHaveTextContent('talk.PPTX'))
        await sendIt()
        await waitFor(() => expect(s.sent).toHaveLength(1))
        expect(s.sent[0]!.flatMap(block => block.resource?.mimeType ?? [])).toEqual(
            ['docx', 'xlsx', 'pptx'].map(type)
        )
    })

    it('says what to do with an older one', async () => {
        const s = await mount()
        await pick(file('old.doc', '\xd0\xcf\0\0'))
        expect(
            await screen.findByText(/old\.doc is in an Office format.*save it as \.docx/)
        ).toHaveAttribute('role', 'status')
        expect(s.sent).toHaveLength(0)
    })
})

describe('ChatShell: what of a document was read', () => {
    const notes = Array.from({ length: 5 }, (_, i) => `slide ${i + 1}: 1 chart was not read`)

    it('uses the engine’s word, and shows some notes with the rest behind a button', async () => {
        await mount([
            { name: 'talk.pptx', unit: 'slide', pages: 9, firstPage: 1, lastPage: 1, notes },
        ])
        await pick(file('talk.pptx'))
        await chips()
        await sendIt()
        expect(await shown()).toHaveTextContent('talk.pptx')
        const group = await screen.findByRole('group', { name: 'Not read in full' })
        expect(await shown()).toHaveTextContent('9 slides · only slide 1 was sent to the model')
        expect(within(group).getAllByRole('listitem')).toHaveLength(3)
        const more = within(group).getByRole('button', { name: 'Show 2 more' })
        expect(more).toHaveAttribute('aria-expanded', 'false')
        more.focus()
        await userEvent.keyboard('{Enter}')
        expect(within(group).getAllByRole('listitem')).toHaveLength(5)
    })

    it('says nothing of the only part of a file', async () => {
        await mount([
            {
                name: 'letter.docx',
                unit: 'part',
                pages: 1,
                firstPage: 1,
                lastPage: 1,
                notes: ['part 1: 1 picture was not read'],
            },
        ])
        await pick(file('letter.docx'))
        await chips()
        await sendIt()
        const group = await screen.findByRole('group', { name: 'Not read in full' })
        expect(within(group).getByRole('listitem')).toHaveTextContent(/^1 picture was not read$/)
        expect(await shown()).toHaveTextContent(/^letter\.docx1 KB$/)
    })

    it.each([
        ['all of it', 2, /^book\.xlsx1 KB$/],
        ['some of it', 1, /^book\.xlsx1 KB · only some of it was sent to the model$/],
    ])('names no part of a workbook whose notes name the sheet: %s', async (_, lastPage, chip) => {
        const notes = [
            'Sheet Forecast, C6: 1 formula has no result saved in the file',
            'Sheet Long, rows 90 to 200: not read, there is no room',
        ]
        await mount([{ name: 'book.xlsx', unit: 'part', pages: 2, firstPage: 1, lastPage, notes }])
        await pick(file('book.xlsx'))
        await chips()
        await sendIt()
        const group = await screen.findByRole('group', { name: 'Not read in full' })
        const said = within(group).getAllByRole('listitem')
        expect(said.map(item => item.textContent)).toEqual(notes)
        expect(await shown()).toHaveTextContent(chip)
    })

    it('keeps a warning about order apart from text that was not read', async () => {
        const order =
            'page 1: right-to-left text, where the order of words, numbers and table cells may be wrong; check the document'
        await mount([
            { name: 'a.pdf', unit: 'page', pages: 1, notes: [order] },
            { name: 'b.pdf', unit: 'page', pages: 2, notes: [order, 'page 2: 3 letters'] },
        ])
        await pick(file('a.pdf'), file('b.pdf'))
        await waitFor(async () => expect(await chips()).toHaveTextContent('b.pdf'))
        await sendIt()
        const group = await screen.findByRole('group', { name: 'Check this document: a.pdf' })
        expect(group).toHaveTextContent('may be wrong')
        expect(screen.queryByRole('group', { name: 'Not read in full: a.pdf' })).toBeNull()
        expect(screen.getByRole('group', { name: 'Check this document: b.pdf' })).toBeVisible()
        const missing = screen.getByRole('group', { name: 'Not read in full: b.pdf' })
        expect(within(missing).getAllByRole('listitem')).toHaveLength(1)
        // One block, so that every heading starts at the same edge.
        expect(missing.parentElement).toBe(group.parentElement)
    })

    it('shows notes as plain text, with hidden characters written out', async () => {
        const bad = '<img src=x onerror=alert(1)> \u202epage'
        await mount([{ name: 'a.pdf', pages: 1, notes: [bad] }])
        await pick(file('a.pdf'))
        await chips()
        await sendIt()
        const group = await screen.findByRole('group', { name: 'Not read in full' })
        expect(group).toHaveTextContent('<img src=x onerror=alert(1)> ⟨U+202E⟩page')
        expect(group.querySelector('img')).toBeNull()
    })

    it('names a document the message only mentioned in the folder', async () => {
        await mount([{ name: 'plan.docx', unit: 'part', pages: 2, notes: ['part 1: x'] }])
        await sendIt()
        expect(await shown()).toHaveTextContent('plan.docx2 parts')
        expect(screen.getByRole('group', { name: 'Not read in full' })).toBeVisible()
    })

    it('says it again in a reopened chat, by document', async () => {
        const read = [{ name: 'a.docx', unit: 'part', pages: 3, firstPage: 1, lastPage: 2, notes }]
        const kept = { s9: { documents: [{ message: 'msg-1', names: ['a.docx', 'b.pdf'], read }] } }
        const s = await mount(
            [],
            { metadata: { load: async () => kept, save: async () => undefined } } as never,
            [{ sessionId: 's9', cwd: '/work/notes', title: 'Old chat' }]
        )
        s.engine.on('session/load', () => {
            s.engine.update('s9', {
                sessionUpdate: 'user_message_chunk',
                content: { type: 'text', text: 'what does it say?' },
                _meta: { saya: { messageId: 'msg-1' } },
            })
            return { modes: MODES, configOptions: [] }
        })
        await userEvent.click((await screen.findAllByRole('button', { name: /Old chat/ }))[0]!)
        expect(await shown()).toHaveTextContent(
            'a.docx3 parts · only parts 1-2 were sent to the modelb.pdf'
        )
        expect(screen.getByRole('group', { name: 'Not read in full: a.docx' })).toBeVisible()
        expect(screen.getByText(/no longer has these documents/)).toBeVisible()
        expect(screen.getByLabelText('Choose a document')).toHaveAttribute(
            'accept',
            expect.stringContaining('.docx')
        )
    })
})
