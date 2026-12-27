import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const LIMITS = { maxInstructionFiles: 64, maxSkills: 256, maxDescriptionChars: 200 }
const saya = { mcp: { maxServers: 32, maxErrorChars: 200 }, sessionDetails: LIMITS }
const STARTING = { name: 'notes', status: 'starting', tools: 0 }
const READY = { name: 'notes', status: 'connected', tools: 2 }
const LATE = { name: 'notes', status: 'failed', tools: 0, timedOut: true, error: 'no answer' }

/** A chat whose first message is on its way; `now` is how its server stands. */
async function chat(row: object) {
    const user = userEvent.setup({ advanceTimers: ms => vi.advanceTimersByTime(ms) })
    const { engine, client } = fakeSetup()
    let rows = [row]
    const agentCapabilities = { ...INIT.agentCapabilities, _meta: { saya } }
    engine.on('initialize', () => ({ ...INIT, agentCapabilities }))
    engine.on('session/prompt', () => SILENT)
    engine.on('session/close', () => ({}))
    engine.on('_saya/sessionDetails', () => ({
        instructionFiles: [],
        skills: [],
        mcpServers: rows,
    }))
    render(<ChatShell client={client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(client).getSnapshot().engine.state).toBe('ready'))
    const send = async () => {
        const before = engine.count('session/prompt')
        await user.type(screen.getByRole('textbox', { name: 'Message' }), 'hi{Enter}')
        await waitFor(() => expect(engine.count('session/prompt')).toBe(before + 1))
    }
    await send()
    return {
        engine,
        user,
        send,
        now: (next: object) => void (rows = [next]),
        answer: () => act(async () => engine.reply('session/prompt', { stopReason: 'end_turn' })),
        pass: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
        reads: () => engine.count('_saya/sessionDetails'),
    }
}
const line = (words: RegExp) => screen.findByText(words)

describe('an MCP server that is slow to start', () => {
    beforeEach(() => void vi.useFakeTimers({ shouldAdvanceTime: true }))
    afterEach(() => void vi.useRealTimers())

    it('is said while the first answer runs, and not in the seconds it is given', async () => {
        const { pass, reads } = await chat(STARTING)
        await pass(3000)
        expect(reads()).toBe(0)
        await pass(4000)
        const said = await line(/The MCP server notes is still starting/)
        expect(said).toHaveAttribute('role', 'status')
        expect(within(said).getByRole('button', { name: 'MCP servers' })).toBeVisible()
    })

    it('that joined later says so until the next message', async () => {
        const { answer, now, pass, send, reads } = await chat(STARTING)
        await answer()
        await line(/still starting/)
        now(READY)
        await pass(3500)
        await line(
            /The MCP server notes is ready\. SAYA can use its 2 tools from your next message/
        )
        expect(screen.queryByText(/still starting/)).toBeNull()
        const asked = reads()
        await pass(30_000)
        expect(reads()).toBe(asked)
        await send()
        expect(screen.queryByText(/notes is ready/)).toBeNull()
        await answer()
        expect(screen.queryByText(/notes is ready/)).toBeNull()
    })

    it('that ran out of time leads to its test, and goes with the next message', async () => {
        const { answer, now, pass, send, user } = await chat(STARTING)
        await answer()
        await line(/still starting/)
        now(LATE)
        await pass(3500)
        const said = await line(/The MCP server notes did not answer in time/)
        expect(screen.queryByText(/did not start/)).toBeNull()
        await user.click(within(said).getByRole('button', { name: 'Test it in Settings' }))
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        expect(dialog.getByRole('tab', { name: 'MCP servers' })).toHaveAttribute(
            'aria-selected',
            'true'
        )
        await user.keyboard('{Escape}')
        await send()
        expect(screen.queryByText(/did not answer in time/)).toBeNull()
        await answer()
        expect(screen.queryByText(/did not answer in time/)).toBeNull()
    })

    it('can be put away while it starts, and its end is still said', async () => {
        const { answer, now, pass, user } = await chat(STARTING)
        await answer()
        const said = await line(/still starting/)
        await user.click(within(said).getByRole('button', { name: 'Dismiss' }))
        expect(screen.queryByText(/still starting/)).toBeNull()
        now(LATE)
        await pass(3500)
        await line(/did not answer in time/)
    })

    it('says nothing of one that was there from the start', async () => {
        const { answer, pass, reads } = await chat(READY)
        await answer()
        await pass(20_000)
        expect(reads()).toBe(1)
        expect(screen.queryByText(/MCP server/)).toBeNull()
    })
})
