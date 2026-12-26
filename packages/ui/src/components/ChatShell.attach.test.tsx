import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, MODES, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const ATTACH = { maxItems: 8, maxItemBytes: 16384, maxTotalBytes: 65536 }
type Prompt = {
    sessionId: string
    prompt: { type: string; text?: string }[]
    _meta?: { saya: { context: { kind: string; label: string; text: string }[] } }
}

async function mount({ attach = true, host = {} as Partial<ChatHost> } = {}) {
    const setup = fakeSetup()
    const prompts: Prompt[] = []
    if (attach)
        setup.engine.on('initialize', () => ({
            ...INIT,
            agentCapabilities: {
                ...INIT.agentCapabilities,
                _meta: { saya: { contextAttach: ATTACH } },
            },
        }))
    setup.engine.on('session/prompt', params => {
        prompts.push(params as Prompt)
        return SILENT
    })
    setup.engine.on('session/list', () => ({
        sessions: ['old', 'other'].map(sessionId => ({ sessionId, cwd: '/w', title: sessionId })),
    }))
    setup.engine.on('session/load', () => ({ modes: MODES, configOptions: [] }))
    render(
        <ChatShell client={setup.client} workspace="/w" host={{ openExternal: vi.fn(), ...host }} />
    )
    await waitFor(() => expect(box()).toBeEnabled())
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().list.status).toBe('ready'))
    const open = async (id: string) => {
        await act(() => store.openSession(id))
        await waitFor(() => expect(box()).toBeEnabled())
    }
    return { prompts, open }
}

const box = () => screen.getByRole('textbox', { name: 'Message' })
const files = () => screen.queryByRole('list', { name: 'Attached files' })
const notes = (text = 'line one\n') => new File([text], 'notes.log', { type: 'text/plain' })
const picker = () => screen.getByLabelText('Choose files', { selector: 'input' })

async function chooseAttach() {
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Attach files' }))
}

describe('ChatShell: attached files', () => {
    it('shows name and size, and sends the text as context with the prompt', async () => {
        const { prompts, open } = await mount()
        await open('old')
        await chooseAttach()
        await userEvent.upload(picker(), notes())
        await waitFor(() => expect(files()).toHaveTextContent('notes.log'))
        expect(files()).toHaveTextContent('1 KB')
        await userEvent.type(box(), 'look{Enter}')
        await waitFor(() => expect(prompts).toHaveLength(1))
        expect(prompts[0]!.prompt).toEqual([{ type: 'text', text: 'look' }])
        expect(prompts[0]!._meta?.saya.context).toEqual([
            { kind: 'text', label: 'notes.log', language: 'log', text: 'line one\n' },
        ])
        expect(files()).toBeNull()
        expect(screen.getByText('Attached: notes.log')).toBeInTheDocument()
    })

    it('can be sent without a message, says when a file is cut, and can be removed', async () => {
        const { prompts, open } = await mount()
        await open('old')
        await userEvent.upload(picker(), [notes('y'.repeat(40_000))])
        await waitFor(() => expect(files()).toHaveTextContent('only the first 16 KB is sent'))
        await userEvent.click(screen.getByRole('button', { name: 'Remove notes.log' }))
        expect(files()).toBeNull()
        await userEvent.upload(picker(), notes())
        await waitFor(() => expect(files()).not.toBeNull())
        await userEvent.click(screen.getByRole('button', { name: 'Send' }))
        await waitFor(() => expect(prompts).toHaveLength(1))
        expect(prompts[0]!.prompt).toEqual([{ type: 'text', text: 'Attached: notes.log' }])
    })

    it('takes a pasted file and says plainly why a file is refused', async () => {
        const { open } = await mount()
        await open('old')
        fireEvent.paste(box(), { clipboardData: { files: [notes()], getData: () => '' } })
        await waitFor(() => expect(files()).toHaveTextContent('notes.log'))
        await userEvent.upload(picker(), new File(['%PDF-1.4'], 'report.pdf'))
        await screen.findByText(/was not attached: this engine cannot read PDF files\./)
        await userEvent.upload(picker(), new File([new Uint8Array([0, 1])], 'blob.dat'))
        await screen.findByText('blob.dat is not a text file.')
    })

    it('keeps files with their chat, also when the chat changes while picking', async () => {
        const { open } = await mount()
        await open('old')
        await chooseAttach()
        await open('other')
        await userEvent.upload(picker(), notes())
        expect(files()).toBeNull()
        await open('old')
        expect(files()).toHaveTextContent('notes.log')
        await open('other')
        expect(files()).toBeNull()
    })

    it('says when the engine cannot take files', async () => {
        const { open } = await mount({ attach: false })
        await open('old')
        fireEvent.paste(box(), { clipboardData: { files: [notes()], getData: () => '' } })
        await screen.findByText(/was not attached: this engine cannot take attached files\./)
        expect(files()).toBeNull()
    })

    it('attaches the files dropped from outside the folder that the host read', async () => {
        let drop: ((d: { paths: string[]; x: number; y: number }) => void) | undefined
        const head = Array.from(new TextEncoder().encode('from outside'))
        const { open } = await mount({
            host: {
                onFilesDropped: handler => {
                    drop = handler
                    return () => undefined
                },
                resolveDropped: async () => ({
                    inside: ['a.md'],
                    outside: 1,
                    files: [{ name: 'memo.txt', size: 12, head }],
                }),
            },
        })
        await open('old')
        act(() => drop!({ paths: ['/w/a.md', '/x/memo.txt', '/x'], x: 0, y: 0 }))
        await waitFor(() => expect(files()).toHaveTextContent('memo.txt'))
        expect(screen.getByRole('list', { name: 'Mentioned files' })).toHaveTextContent('a.md')
        expect(screen.getByText(/1 item was not added/)).toBeInTheDocument()
    })
})
