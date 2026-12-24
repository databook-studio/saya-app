import type { AcpClient, MemoryPair } from '@saya/acp-client'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { scriptedSetup } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

type Setup = { pair: MemoryPair; client: AcpClient }

async function mount(setup: Setup = scriptedSetup()) {
    const sent: string[] = []
    setup.pair.client.send = (send => (line: string) => {
        sent.push(line)
        send(line)
    })(setup.pair.client.send.bind(setup.pair.client))
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Message' })).toBeEnabled())
    return { ...setup, sent }
}

const split = () => fireEvent.keyDown(window, { code: 'Backslash', metaKey: true })
const second = () => screen.queryByRole('region', { name: 'Second chat' })
const boxes = () => screen.getAllByRole('combobox', { name: 'Message' })

/** Opens the split and puts a recorded chat in it. */
async function openSplit(title = 'Summarise the meeting notes') {
    split()
    const pane = await screen.findByRole('region', { name: 'Second chat' })
    const picker = within(pane).getByRole('combobox', { name: 'Second chat' })
    await userEvent.selectOptions(picker, within(picker).getByRole('option', { name: title }))
    await waitFor(() =>
        expect(within(pane).getByRole('combobox', { name: 'Message' })).toBeEnabled()
    )
    return pane
}

describe('ChatShell: split view', () => {
    it('opens a second column with a picker and closes with the cross', async () => {
        await mount()
        expect(second()).toBeNull()
        split()
        const pane = await screen.findByRole('region', { name: 'Second chat' })
        expect(within(pane).getByText('Choose a chat to show beside this one.')).toBeInTheDocument()
        expect(boxes()).toHaveLength(1)
        await userEvent.click(within(pane).getByRole('button', { name: 'Close split view' }))
        expect(second()).toBeNull()
    })

    it('toggles from the keyboard and from the header button', async () => {
        await mount()
        split()
        expect(await screen.findByRole('region', { name: 'Second chat' })).toBeInTheDocument()
        split()
        expect(second()).toBeNull()
        const button = screen.getByRole('button', { name: 'Split view' })
        expect(button).toHaveAttribute('aria-pressed', 'false')
        await userEvent.click(button)
        expect(await screen.findByRole('region', { name: 'Second chat' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Split view' })).toHaveAttribute(
            'aria-pressed',
            'true'
        )
    })

    it('shows the chosen chat with its own transcript and composer, leaving the first chat in view', async () => {
        const setup = await mount()
        const before = storeFor(setup.client).getSnapshot().activeId
        const pane = await openSplit()
        expect(
            within(within(pane).getByRole('log')).getAllByText(/meeting notes/i).length
        ).toBeGreaterThan(0)
        expect(boxes()).toHaveLength(2)
        expect(storeFor(setup.client).getSnapshot().activeId).toBe(before)
    })

    it('keeps the two drafts apart and sends only to the chat whose composer was used', async () => {
        const setup = await mount()
        const pane = await openSplit()
        const [first, other] = boxes()
        await userEvent.type(first!, 'draft for the first chat')
        expect(other).toHaveValue('')
        await userEvent.type(
            within(pane).getByRole('combobox', { name: 'Message' }),
            'hello second{Enter}'
        )
        await waitFor(() => expect(setup.sent.some(l => l.includes('session/prompt'))).toBe(true))
        const prompts = setup.sent
            .map(l => JSON.parse(l) as { method?: string; params?: { sessionId?: string } })
            .filter(f => f.method === 'session/prompt')
        expect(prompts).toHaveLength(1)
        expect(prompts[0]!.params!.sessionId).toBe('past-2')
        expect(first).toHaveValue('draft for the first chat')
        expect(within(pane).getByText('hello second')).toBeInTheDocument()
        const log = screen.getAllByRole('log', { name: 'Conversation' })
        expect(within(log[0]!).queryByText('hello second')).toBeNull()
    })

    it('stops only the chat whose Stop was pressed', async () => {
        const setup = await mount(scriptedSetup(60))
        const pane = await openSplit()
        await userEvent.type(
            within(pane).getByRole('combobox', { name: 'Message' }),
            'long task{Enter}'
        )
        await userEvent.click(await within(pane).findByRole('button', { name: 'Stop' }))
        await waitFor(() => {
            const cancels = setup.sent
                .map(l => JSON.parse(l) as { method?: string; params?: { sessionId?: string } })
                .filter(f => f.method === 'session/cancel')
            expect(cancels.map(c => c.params?.sessionId)).toEqual(['past-2'])
        })
    })

    it('returns to the picker when the chat in view becomes the second one', async () => {
        await mount()
        const pane = await openSplit()
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        await userEvent.click(
            within(nav).getByRole('button', { name: /^Summarise the meeting notes/ })
        )
        expect(
            await within(pane).findByText('Choose a chat to show beside this one.')
        ).toBeInTheDocument()
    })
})
