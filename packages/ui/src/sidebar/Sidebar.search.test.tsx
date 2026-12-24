import { act, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import type { FakeEngine } from '../../test/fake-engine'
import { openShell } from '../../test/pages-engine'

const advertised = {
    sessionSearch: { minQueryChars: 2, maxQueryChars: 100, maxHits: 50 },
}

const hit = (sessionId: string, title: string, snippet: string) => ({
    sessionId,
    cwd: '/elsewhere/shop',
    title,
    snippet,
})

const search = () => screen.getByRole('searchbox', { name: 'Search chats' })
const nav = () => screen.getByRole('navigation', { name: 'Sessions' })
const asked = (engine: FakeEngine) =>
    engine.received.filter(f => f.method === '_saya/sessions/search').map(f => f.params)

async function shell(answer: (query: string) => unknown) {
    return openShell(
        advertised,
        engine => {
            engine.on('_saya/sessions/search', p => answer(String(p.query)))
            engine.on('session/load', p => {
                engine.update(p.sessionId as string, {
                    sessionUpdate: 'agent_message_chunk',
                    content: { type: 'text', text: 'The parser drops quoted commas.' },
                })
                return { modes: undefined, configOptions: [] }
            })
        },
        {},
        { chat: false }
    )
}

describe('searching saved chats', () => {
    it('asks once after typing stops and shows title, folder and marked words', async () => {
        const { engine } = await shell(() => ({
            hits: [hit('far', 'Fix the parser', '…drops Quoted commas.')],
            truncated: false,
        }))
        await userEvent.type(search(), 'quoted')
        const section = await within(nav()).findByRole('region', { name: 'Other saved chats' })
        expect(asked(engine)).toEqual([{ query: 'quoted' }])
        expect(section).toHaveTextContent('Fix the parser')
        expect(section).toHaveTextContent('shop')
        expect(section.querySelector('mark')).toHaveTextContent('Quoted')
        expect(within(nav()).queryByText(/Not every saved chat/)).toBeNull()
    })

    it('says when chats were left unread', async () => {
        await shell(() => ({ hits: [], truncated: true }))
        await userEvent.type(search(), 'zz')
        expect(
            await within(nav()).findByText('Not every saved chat was searched.')
        ).toBeInTheDocument()
    })

    it('does not ask for one letter, and clears with the box', async () => {
        const { engine } = await shell(() => ({
            hits: [hit('far', 'Fix the parser', 'commas')],
            truncated: false,
        }))
        await userEvent.type(search(), 'c')
        await act(() => new Promise(resolve => setTimeout(resolve, 400)))
        expect(asked(engine)).toEqual([])
        await userEvent.type(search(), 'o')
        await within(nav()).findByText('Fix the parser')
        await userEvent.clear(search())
        await waitFor(() => expect(within(nav()).queryByText('Fix the parser')).toBeNull())
    })

    it('opens the chat in its own folder and finds the words in it', async () => {
        const { engine } = await shell(() => ({
            hits: [hit('far', 'Fix the parser', 'quoted commas')],
            truncated: false,
        }))
        await userEvent.type(search(), 'quoted commas')
        await userEvent.click(await within(nav()).findByRole('button', { name: /Fix the parser/ }))
        expect(await screen.findByRole('searchbox', { name: 'Find in chat' })).toHaveValue(
            'quoted commas'
        )
        const load = engine.received.find(f => f.method === 'session/load')
        expect(load?.params).toMatchObject({ sessionId: 'far', cwd: '/elsewhere/shop' })
    })

    it('shows a listed chat once, with its snippet', async () => {
        await shell(() => ({
            hits: [hit('s1', 'ignored', 'you said quoted')],
            truncated: false,
        }))
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hello{Enter}')
        await userEvent.type(search(), 'quoted')
        await waitFor(() => expect(nav()).toHaveTextContent('you said quoted'))
        expect(within(nav()).queryByRole('region', { name: 'Other saved chats' })).toBeNull()
    })
})
