import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

type Setup = ReturnType<typeof fakeSetup>

async function mount(host: Partial<ChatHost> = {}) {
    const setup = fakeSetup()
    const prompts: { id: unknown; params: { prompt: unknown[] } }[] = []
    setup.engine.on('session/prompt', params => {
        prompts.push({
            id: setup.engine.received.at(-1)!.id,
            params: params as { prompt: unknown[] },
        })
        return SILENT
    })
    render(
        <ChatShell
            client={setup.client}
            workspace="/work/notes"
            host={{ openExternal: vi.fn(), ...host }}
        />
    )
    await waitFor(() => expect(box()).toBeEnabled())
    return { ...setup, prompts }
}

const box = () => screen.getByRole('combobox', { name: 'Message' })
const answer = (s: Setup, id: unknown, result: unknown) => s.engine.send({ id, result })
const fail = (s: Setup, id: unknown) =>
    s.engine.send({ id, error: { code: -32603, message: 'provider refused' } })
const texts = (prompt: unknown[]) =>
    prompt.flatMap(b =>
        (b as { type: string }).type === 'text' ? [(b as { text: string }).text] : []
    )

describe('ComposerArea: @ mentions', () => {
    const searchFiles = vi.fn((_cwd: string, query: string) =>
        Promise.resolve(['src/app.ts', 'src/util.ts'].filter(p => p.includes(query)))
    )

    it('sends a chosen file as a resource_link next to the text, and lists it on the bubble', async () => {
        const s = await mount({ searchFiles })
        await userEvent.type(box(), 'explain @ap')
        await userEvent.keyboard('{Enter}')
        expect(searchFiles).toHaveBeenCalledWith('/work/notes', 'ap', 50)
        expect(screen.getByRole('list', { name: 'Mentioned files' })).toHaveTextContent('app.ts')
        await userEvent.type(box(), '{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        expect(s.prompts[0]!.params.prompt).toEqual([
            { type: 'text', text: 'explain' },
            { type: 'resource_link', uri: 'file:///work/notes/src/app.ts', name: 'app.ts' },
        ])
        expect(await screen.findByText('Attached: app.ts')).toBeInTheDocument()
        expect(screen.queryByRole('list', { name: 'Mentioned files' })).toBeNull()
    })

    it('can remove a chip before sending, and a file alone is enough to send', async () => {
        const s = await mount({ searchFiles })
        await userEvent.type(box(), '@ut{Enter}')
        await userEvent.click(screen.getByRole('button', { name: 'Remove src/util.ts' }))
        expect(screen.queryByRole('list', { name: 'Mentioned files' })).toBeNull()
        await userEvent.type(box(), '@ut{Enter}{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        expect(texts(s.prompts[0]!.params.prompt)).toEqual([])
    })

    it('has no @ list when the host cannot search', async () => {
        await mount()
        await userEvent.type(box(), '@a')
        expect(screen.queryByRole('listbox')).toBeNull()
    })
})

describe('ComposerArea: queue while a turn runs', () => {
    it('queues on Enter, shows it above the composer, and sends it when the turn ends', async () => {
        const s = await mount()
        await userEvent.type(box(), 'first{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        expect(box()).toBeEnabled()
        await userEvent.type(box(), 'second{Enter}')
        expect(screen.getByRole('list', { name: 'Queued messages' })).toHaveTextContent('second')
        expect(box()).toHaveValue('')
        expect(s.prompts).toHaveLength(1)
        answer(s, s.prompts[0]!.id, { stopReason: 'end_turn' })
        await waitFor(() => expect(s.prompts).toHaveLength(2))
        expect(texts(s.prompts[1]!.params.prompt)).toEqual(['second'])
        expect(screen.queryByRole('list', { name: 'Queued messages' })).toBeNull()
    })

    it('keeps the queue when the turn failed, and lets the user send it by hand', async () => {
        const s = await mount()
        await userEvent.type(box(), 'first{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        await userEvent.type(box(), 'second{Enter}')
        fail(s, s.prompts[0]!.id)
        await screen.findByText(/Provider refused/)
        expect(s.prompts).toHaveLength(1)
        await userEvent.click(await screen.findByRole('button', { name: 'Send queued message' }))
        await waitFor(() => expect(s.prompts).toHaveLength(2))
    })

    it('keeps the queue when the user stopped the turn', async () => {
        const s = await mount()
        await userEvent.type(box(), 'first{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        await userEvent.type(box(), 'second{Enter}{Escape}')
        await waitFor(() => expect(s.engine.count('session/cancel')).toBe(1))
        answer(s, s.prompts[0]!.id, { stopReason: 'cancelled' })
        await screen.findByText('Stopped.')
        expect(screen.getByRole('list', { name: 'Queued messages' })).toHaveTextContent('second')
        expect(s.prompts).toHaveLength(1)
    })

    it('lets a queued message be removed or taken back for editing', async () => {
        const s = await mount()
        await userEvent.type(box(), 'first{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        await userEvent.type(box(), 'second{Enter}third{Enter}')
        await userEvent.click(screen.getAllByRole('button', { name: 'Remove queued message' })[0]!)
        await userEvent.click(screen.getByRole('button', { name: 'Edit queued message' }))
        expect(box()).toHaveValue('third')
        expect(screen.queryByRole('list', { name: 'Queued messages' })).toBeNull()
        answer(s, s.prompts[0]!.id, { stopReason: 'end_turn' })
        await screen.findByRole('button', { name: 'Send' })
        expect(s.prompts).toHaveLength(1)
    })

    it('stops the turn on Escape and sends nothing else', async () => {
        const s = await mount()
        await userEvent.type(box(), 'first{Enter}{Escape}')
        await waitFor(() => expect(s.engine.count('session/cancel')).toBe(1))
    })
})

describe('ComposerArea: prompt history', () => {
    it("brings back this chat's earlier prompts with the arrow keys", async () => {
        const s = await mount()
        await userEvent.type(box(), 'first{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        answer(s, s.prompts[0]!.id, { stopReason: 'end_turn' })
        await screen.findByRole('button', { name: 'Send' })
        box().focus()
        await userEvent.keyboard('{ArrowUp}')
        expect(box()).toHaveValue('first')
    })
})

describe('ComposerArea: shortcuts help', () => {
    it('opens with Cmd+/ and lists the composer keys and the window keys', async () => {
        await mount()
        fireEvent.keyDown(window, { code: 'Slash', metaKey: true })
        const dialog = await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })
        expect(within(dialog).getByText('Mention a file')).toBeInTheDocument()
        expect(within(dialog).getByText('Show or hide the sidebar')).toBeInTheDocument()
    })
})

describe('ComposerArea: queued message with a file', () => {
    it('names the mentioned file on the queued chip', async () => {
        const searchFiles = () => Promise.resolve(['src/app.ts'])
        const s = await mount({ searchFiles })
        await userEvent.type(box(), 'first{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        await userEvent.type(box(), '@ap{Enter}second{Enter}')
        expect(screen.getByRole('list', { name: 'Queued messages' })).toHaveTextContent(
            'second @app.ts'
        )
        answer(s, s.prompts[0]!.id, { stopReason: 'end_turn' })
        await waitFor(() => expect(s.prompts).toHaveLength(2))
        expect(s.prompts[1]!.params.prompt).toEqual([
            { type: 'text', text: 'second' },
            { type: 'resource_link', uri: 'file:///work/notes/src/app.ts', name: 'app.ts' },
        ])
    })
})
