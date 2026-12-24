import type { AcpClient } from '@saya/acp-client'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, scriptedSetup } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const DETAILS = {
    instructionFiles: [{ path: 'AGENTS.md', bytes: 10 }],
    skills: [{ name: 'tidy', description: 'Tidies a parser' }],
    context: {
        windowTokens: 100,
        usedTokens: 90,
        parts: [{ kind: 'messages', tokens: 5, estimated: true }],
    },
    memory: { enabled: false, mode: 'off' },
}

const advertising = {
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: {
            saya: {
                sessionDetails: {
                    maxInstructionFiles: 64,
                    maxSkills: 256,
                    maxDescriptionChars: 200,
                },
            },
        },
    },
}

/** A fake engine whose every turn reports usage, a title once, and the context size. */
function engine(used = 90) {
    const s = fakeSetup()
    s.engine.on('initialize', () => advertising)
    s.engine.on('_saya/sessionDetails', () => DETAILS)
    s.engine.on('session/list', () => ({ sessions: [] }))
    let turns = 0
    s.engine.on('session/prompt', params => {
        const id = params.sessionId as string
        s.engine.update(id, { sessionUpdate: 'usage_update', used, size: 100 })
        if (++turns === 1)
            s.engine.update(id, { sessionUpdate: 'session_info_update', title: 'Engine title' })
        return {
            stopReason: 'end_turn',
            _meta: {
                saya: {
                    turnUsage: {
                        inputTokens: 1234,
                        outputTokens: 56,
                        cost: { amount: 0.0021, currency: 'USD' },
                    },
                },
            },
        }
    })
    return s
}

async function mount(setup: { client: AcpClient }, host: Partial<ChatHost> = {}) {
    render(
        <ChatShell
            client={setup.client}
            workspace="/work/notes"
            host={{ openExternal: vi.fn(), ...host }}
        />
    )
    await waitFor(() => expect(box()).toBeEnabled())
}

const box = () => screen.getByRole('combobox', { name: 'Message' })
const say = (text: string) => userEvent.type(box(), `${text}{Enter}`)
const title = () => screen.getByRole('heading', { level: 1 })

describe('ChatShell: the title the engine sent', () => {
    it('names the chat in the header and the sidebar, and a rename always wins', async () => {
        const s = engine()
        await mount(s)
        await say('first words')
        await waitFor(() => expect(title()).toHaveTextContent('Engine title'))
        const nav = screen.getByRole('navigation', { name: 'Sessions' })
        expect(within(nav).getByRole('button', { name: /^Engine title/ })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Actions for Engine title' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /^Rename/ }))
        const input = await screen.findByRole('textbox', { name: 'Chat name' })
        await userEvent.clear(input)
        await userEvent.type(input, 'Mine{Enter}')
        await waitFor(() => expect(title()).toHaveTextContent('Mine'))
        await say('again')
        await waitFor(() => expect(s.engine.count('session/prompt')).toBe(2))
        expect(title()).toHaveTextContent('Mine')
    })
})

describe('ChatShell: turn usage', () => {
    it('ends a turn with the input and output the provider reported, and the cost when sent', async () => {
        await mount(engine())
        await say('hi')
        expect(await screen.findByText(/1\.2k in · 56 out · \$0\.0021/)).toBeInTheDocument()
    })

    it('sums the turns in a Usage popover, and has none before any usage', async () => {
        await mount(engine())
        expect(screen.queryByRole('button', { name: 'Session usage' })).toBeNull()
        await say('one')
        await screen.findByText(/1\.2k in/)
        await say('two')
        await waitFor(() => expect(screen.getAllByText(/1\.2k in/)).toHaveLength(2))
        await userEvent.click(screen.getByRole('button', { name: 'Session usage' }))
        const box = await screen.findByRole('dialog', { name: 'Session usage' })
        expect(box).toHaveTextContent('Input2.5k tokens')
        expect(box).toHaveTextContent('Output112 tokens')
        expect(box).toHaveTextContent('Cost$0.0042')
        expect(box).toHaveTextContent('2 turns')
    })
})

describe('ChatShell: compacting', () => {
    it('offers Compact from 80% of the window and sends /compact', async () => {
        const s = engine(90)
        await mount(s)
        expect(screen.queryByRole('button', { name: 'Compact' })).toBeNull()
        await say('fill it')
        const compact = await screen.findByRole('button', { name: 'Compact' })
        await userEvent.click(compact)
        await waitFor(() => expect(s.engine.count('session/prompt')).toBe(2))
        const prompt = s.engine.received.filter(f => f.method === 'session/prompt').at(-1)
        expect(prompt?.params).toMatchObject({ prompt: [{ type: 'text', text: '/compact' }] })
    })

    it('does not offer it below 80%', async () => {
        await mount(engine(79))
        await say('hi')
        await screen.findByText(/1\.2k in/)
        expect(screen.queryByRole('button', { name: 'Compact' })).toBeNull()
    })
})

describe('ChatShell: what the engine loaded', () => {
    it('reads the details when the ring opens and shows them', async () => {
        const s = engine()
        await mount(s)
        await say('hi')
        await screen.findByText(/1\.2k in/)
        const before = s.engine.count('_saya/sessionDetails')
        await userEvent.click(screen.getByRole('button', { name: /^Context: / }))
        const box = await screen.findByRole('dialog', { name: 'Environment and context' })
        await waitFor(() => expect(s.engine.count('_saya/sessionDetails')).toBeGreaterThan(before))
        expect(await within(box).findByText('Tidies a parser')).toBeInTheDocument()
        expect(within(box).getByText('Memory: off')).toBeInTheDocument()
        expect(within(box).getByRole('list', { name: 'Context breakdown' })).toHaveTextContent(
            '(estimate)'
        )
    })

    it('opens an instruction file in the Files pane', async () => {
        const read = vi.fn(async () => ({
            kind: 'text' as const,
            text: '# rules',
            size: 7,
        }))
        const files = { list: vi.fn(async () => ({ entries: [], truncated: false })), read }
        const s = engine()
        await mount(s, { files })
        await say('hi')
        await screen.findByText(/1\.2k in/)
        await userEvent.click(screen.getByRole('button', { name: /^Context: / }))
        await userEvent.click(await screen.findByRole('button', { name: /AGENTS\.md/ }))
        await waitFor(() => expect(read).toHaveBeenCalledWith('/work/notes', 'AGENTS.md'))
        expect(await screen.findByRole('button', { name: 'Back to files' })).toBeInTheDocument()
    })

    it('the playground engine advertises and answers them', async () => {
        const setup = scriptedSetup()
        await mount(setup)
        await say('weekly report')
        await screen.findByText(/1\.2k in/)
        await userEvent.click(screen.getByRole('button', { name: /^Context: / }))
        expect(await screen.findByText('Memory: on (assisted)')).toBeInTheDocument()
    })
})

describe('ChatShell: split view context', () => {
    it("the second column has its own ring, which opens that chat's context", async () => {
        const setup = scriptedSetup()
        const sent: string[] = []
        setup.pair.client.send = (send => (line: string) => {
            sent.push(line)
            send(line)
        })(setup.pair.client.send.bind(setup.pair.client))
        await mount(setup)
        fireEvent.keyDown(window, { code: 'Backslash', metaKey: true })
        const pane = await screen.findByRole('region', { name: 'Second chat' })
        const picker = within(pane).getByRole('combobox', { name: 'Second chat' })
        await userEvent.selectOptions(
            picker,
            within(picker).getByRole('option', { name: 'Summarise the meeting notes' })
        )
        await waitFor(() =>
            expect(within(pane).getByRole('combobox', { name: 'Message' })).toBeEnabled()
        )
        await userEvent.click(within(pane).getByRole('button', { name: /^Context: / }))
        const box = await screen.findByRole('dialog', { name: 'Environment and context' })
        await waitFor(() =>
            expect(
                sent
                    .map(l => JSON.parse(l) as { method?: string; params?: { sessionId?: string } })
                    .filter(f => f.method === '_saya/sessionDetails')
                    .map(f => f.params?.sessionId)
            ).toEqual(['past-2'])
        )
        expect(await within(box).findByText('Memory: on (assisted)')).toBeInTheDocument()
    })
})
