import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { ChatShell } from './ChatShell'

const caps = {
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: {
            saya: {
                forkSession: { messageIds: 'msg-<n>' },
                rewind: { scopes: ['conversation', 'files', 'both'] },
            },
        },
    },
}

async function mount() {
    const setup = fakeSetup()
    const { engine } = setup
    engine.on('initialize', () => caps)
    engine.on('session/close', () => ({}))
    let turn = 0
    engine.on('session/prompt', p => {
        engine.chunk(p.sessionId as string, `answer ${++turn}`)
        return { stopReason: 'end_turn', _meta: { saya: { messageId: `msg-${turn}` } } }
    })
    engine.on('session/load', p => {
        const id = p.sessionId as string
        const upto = id === 's1' ? 1 : 1
        for (let n = 1; n <= upto; n++) {
            const _meta = { saya: { messageId: `msg-${n}` } }
            engine.update(id, {
                sessionUpdate: 'user_message_chunk',
                content: { type: 'text', text: `question ${n}` },
                _meta,
            })
            engine.update(id, {
                sessionUpdate: 'agent_message_chunk',
                content: { type: 'text', text: `answer ${n}` },
                _meta,
            })
        }
        return { modes: undefined, configOptions: [] }
    })
    render(
        <ChatShell client={setup.client} workspace="/work/notes" host={{ openExternal: vi.fn() }} />
    )
    const box = await screen.findByRole('combobox', { name: 'Message' })
    await waitFor(() => expect(box).toBeEnabled())
    for (const text of ['question 1', 'question 2']) {
        await userEvent.type(box, `${text}{Enter}`)
        await screen.findByText(`answer ${text.slice(-1)}`)
    }
    return { ...setup, box }
}

describe('ChatShell: rewind and fork', () => {
    it('rewinds after a dry run, reloads the transcript and gives the message back to the composer', async () => {
        const { engine, box } = await mount()
        engine.on('_saya/rewind', p => ({
            dryRun: p.dryRun,
            turnsRemoved: 1,
            files: p.scope === 'conversation' ? [] : ['out.txt'],
            skipped: [],
        }))
        await userEvent.click(screen.getAllByRole('button', { name: 'Rewind to here…' })[0]!)
        const dialog = await screen.findByRole('alertdialog')
        expect(await within(dialog).findByText('out.txt')).toBeInTheDocument()
        await userEvent.click(within(dialog).getByRole('button', { name: 'Rewind' }))
        await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull())
        const calls = engine.received.filter(f => f.method === '_saya/rewind')
        expect(calls.map(f => (f.params as { dryRun: boolean }).dryRun)).toEqual([true, false])
        expect(calls[1]!.params).toMatchObject({ messageId: 'msg-1', scope: 'both' })
        await waitFor(() => expect(screen.queryByText('answer 2')).toBeNull())
        expect(screen.getByText('answer 1')).toBeInTheDocument()
        await waitFor(() => expect(box).toHaveValue('question 2'))
    })

    it('forks from a message into a new chat named after the parent', async () => {
        const { engine } = await mount()
        engine.on('_saya/forkSession', () => ({ sessionId: 'fork-1', configOptions: [] }))
        await userEvent.click(screen.getAllByRole('button', { name: 'Fork from here' })[1]!)
        await waitFor(() => expect(engine.count('_saya/forkSession')).toBe(1))
        expect(engine.received.find(f => f.method === '_saya/forkSession')?.params).toEqual({
            sessionId: 's1',
            messageId: 'msg-1',
        })
        const main = screen.getByRole('main')
        await waitFor(() =>
            expect(within(main).getAllByText(/\(fork\)$/).length).toBeGreaterThan(0)
        )
        expect(screen.getAllByText(/\(fork\)$/).length).toBeGreaterThan(0)
    })

    it('shows the engine’s reason and keeps Files off when it cannot restore them', async () => {
        const { engine } = await mount()
        engine.on('_saya/rewind', p => {
            if (p.scope === 'conversation')
                return { dryRun: true, turnsRemoved: 1, files: [], skipped: [] }
            throw { code: -32603, message: 'that message came before this session’s current run' }
        })
        await userEvent.click(screen.getAllByRole('button', { name: 'Rewind to here…' })[0]!)
        const dialog = await screen.findByRole('alertdialog')
        expect(await within(dialog).findByText(/came before this session/)).toBeInTheDocument()
        expect(within(dialog).getByRole('radio', { name: /^Files/ })).toBeDisabled()
        expect(within(dialog).getByRole('radio', { name: /^Both/ })).toBeDisabled()
    })
})
