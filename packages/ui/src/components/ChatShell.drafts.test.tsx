import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, MODES, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const newHost = (over: Partial<ChatHost> = {}): ChatHost => ({ openExternal: vi.fn(), ...over })
const box = () => screen.getByRole('combobox', { name: 'Message' })
const chips = (name: string) => screen.queryByRole('list', { name })
const png = () => new File([new Uint8Array([1, 2, 3])], 'shot.png', { type: 'image/png' })
const big = 'word '.repeat(600)

/** One engine that records two chats, `old` and `other`, and holds every prompt. */
async function mount(host = newHost()) {
    const setup = fakeSetup()
    const prompts: { id: unknown; sessionId: string; text: string }[] = []
    setup.engine.on('session/prompt', params => {
        const p = params as { sessionId: string; prompt: { type: string; text?: string }[] }
        prompts.push({
            id: setup.engine.received.at(-1)!.id,
            sessionId: p.sessionId,
            text: p.prompt[0]?.text ?? '',
        })
        return SILENT
    })
    setup.engine.on('session/list', () => ({
        sessions: ['old', 'other'].map(sessionId => ({ sessionId, cwd: '/w', title: sessionId })),
    }))
    setup.engine.on('session/load', () => ({ modes: MODES, configOptions: [] }))
    setup.engine.on('session/close', () => ({}))
    const view = render(<ChatShell client={setup.client} workspace="/w" host={host} />)
    await waitFor(() => expect(box()).toBeEnabled())
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().list.status).toBe('ready'))
    const open = async (id: string) => {
        await act(() => store.openSession(id))
        await waitFor(() => expect(box()).toBeEnabled())
    }
    return { ...setup, view, store, prompts, open, host }
}

/** Text, a pasted text and an image waiting in the box. */
async function fill(text: string) {
    await userEvent.type(box(), text)
    fireEvent.paste(box(), { clipboardData: { files: [], getData: () => big } })
    fireEvent.paste(box(), { clipboardData: { files: [png()], getData: () => '' } })
    await screen.findByRole('list', { name: 'Attachments' })
}

describe('drafts are kept per chat', () => {
    it('keeps text, pastes and images with their chat, and none follow to another', async () => {
        const s = await mount()
        await s.open('old')
        await fill('about old')
        await s.open('other')
        expect(box()).toHaveValue('')
        expect(chips('Pasted text')).toBeNull()
        expect(chips('Attachments')).toBeNull()
        await s.open('old')
        expect(box()).toHaveValue('about old')
        expect(chips('Pasted text')).not.toBeNull()
        expect(chips('Attachments')).not.toBeNull()
    })

    it("survives opening a worker's record, which has no composer", async () => {
        const s = await mount()
        s.engine.on('session/load', params => ({
            modes: MODES,
            configOptions: [],
            ...(params.sessionId === 'kid'
                ? { _meta: { saya: { readOnly: true, parentSessionId: 'old' } } }
                : {}),
        }))
        await s.open('old')
        await fill('half a thought')
        await act(() => s.store.openSession('kid'))
        expect(screen.queryByRole('combobox', { name: 'Message' })).toBeNull()
        await s.open('old')
        expect(box()).toHaveValue('half a thought')
        expect(chips('Pasted text')).not.toBeNull()
        expect(chips('Attachments')).not.toBeNull()
    })

    it('survives an engine restart (a new client, the same host)', async () => {
        const host = newHost()
        const first = await mount(host)
        await first.open('old')
        await fill('still here')
        first.view.unmount()
        const second = await mount(host)
        await second.open('old')
        expect(box()).toHaveValue('still here')
        expect(chips('Pasted text')).not.toBeNull()
        expect(chips('Attachments')).not.toBeNull()
    })

    it('sends a queued message when its own chat finishes, with another chat in view', async () => {
        const s = await mount()
        await s.open('old')
        await userEvent.type(box(), 'first{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        await userEvent.type(box(), 'second{Enter}')
        await s.open('other')
        await act(async () =>
            s.engine.send({ id: s.prompts[0]!.id, result: { stopReason: 'end_turn' } })
        )
        await waitFor(() => expect(s.prompts).toHaveLength(2))
        expect(s.prompts[1]).toMatchObject({ sessionId: 'old', text: 'second' })
        expect(s.store.getSnapshot().activeId).toBe('other')
    })

    it('keeps a first message in the box when no chat could be opened', async () => {
        const s = await mount()
        s.engine.on('session/new', () => {
            throw { code: -32603, message: 'no provider' }
        })
        await fill('start here')
        await userEvent.type(box(), '{Enter}')
        await screen.findAllByText(/no provider/)
        expect(box()).toHaveValue('start here')
        expect(chips('Pasted text')).not.toBeNull()
        expect(chips('Attachments')).not.toBeNull()
    })

    it('keeps a first message in the box when the new chat refused its settings', async () => {
        const s = await mount()
        s.engine.on('session/set_mode', () => {
            throw { code: -32602, message: 'mode refused' }
        })
        await act(async () => s.store.setDraft({ mode: 'read-only' }))
        await userEvent.type(box(), 'start here{Enter}')
        await screen.findAllByText(/mode refused/)
        await waitFor(() => expect(box()).toHaveValue('start here'))
        expect(s.prompts).toHaveLength(0)
    })

    it('gives everything back when the first prompt fails', async () => {
        const s = await mount()
        await fill('try this')
        await userEvent.type(box(), '{Enter}')
        await waitFor(() => expect(s.prompts).toHaveLength(1))
        await act(async () =>
            s.engine.send({ id: s.prompts[0]!.id, error: { code: -32603, message: 'no credit' } })
        )
        await waitFor(() => expect(box()).toHaveValue('try this'))
        expect(chips('Pasted text')).not.toBeNull()
        expect(chips('Attachments')).not.toBeNull()
    })
})

describe('a deleted chat', () => {
    it('takes its draft with it', async () => {
        const s = await mount()
        await s.open('old')
        await userEvent.type(box(), 'gone soon')
        await userEvent.click(screen.getByRole('button', { name: 'Actions for old' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /^Delete/ }))
        await waitFor(() => expect(s.store.outbox.book.get('old').text).toBe(''))
    })
})
