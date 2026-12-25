import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const STOP =
    'stopped: no progress for 8 of 8 turns (no progress turn recorded); resume with `saya job resume <job>` or raise limits.job.no_progress_turns'

describe('a turn the engine paused', () => {
    it('says so in our words, and Continue carries on', async () => {
        const setup = fakeSetup()
        setup.engine.on('session/prompt', () => SILENT)
        render(
            <ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />
        )
        await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
        await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), 'go{Enter}')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        const frame = () => setup.engine.received.filter(f => f.method === 'session/prompt')
        await act(async () => {
            setup.engine.chunk('s1', 'Partly done.')
            setup.engine.chunk('s1', STOP)
            setup.engine.send({ id: frame()[0]!.id, result: { stopReason: 'end_turn' } })
        })
        expect(await screen.findByText('SAYA paused: it was not making progress.')).toBeVisible()
        expect(screen.queryByText(/saya job|limits\./)).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(frame()).toHaveLength(2))
        expect(JSON.stringify(frame()[1])).toContain('"Continue"')
        expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
    })
})

/** A turn whose answer says why it stopped, in whatever words the engine also sent. */
async function paused(reason: string, sentence: string, said = 'Partly done.') {
    const setup = fakeSetup()
    setup.engine.on('session/prompt', () => SILENT)
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), 'go{Enter}')
    await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
    const frame = setup.engine.received.find(f => f.method === 'session/prompt')!
    await act(async () => {
        if (said) setup.engine.chunk('s1', said)
        setup.engine.chunk('s1', sentence)
        const result = { stopReason: 'end_turn', _meta: { saya: { stopped: { reason } } } }
        setup.engine.send({ id: frame.id, result })
    })
    return setup
}

describe('a turn the engine paused, with its reason', () => {
    it.each([
        ['noProgress', 'SAYA paused: it was not making progress.', true],
        ['repeating', 'SAYA paused: it kept getting the same result.', true],
        ['wallClock', 'SAYA paused: it reached the time limit for one go.', true],
        ['cost', 'SAYA stopped: it reached the spending limit.', false],
        ['limit', 'SAYA paused: it reached a limit.', true],
    ])('%s is said in our words, once', async (reason, ours, resume) => {
        await paused(reason, 'Words the engine may change.')
        expect(await screen.findByText(ours)).toBeVisible()
        expect(screen.getByText('Partly done.')).toBeVisible()
        expect(screen.queryByText(/Words the engine may change/)).toBeNull()
        expect(screen.queryByRole('button', { name: 'Continue' }) !== null).toBe(resume)
    })

    it('leaves no empty reply when the pause is all there was', async () => {
        await paused('repeating', 'Words the engine may change.', '')
        expect(
            await screen.findByText('SAYA paused: it kept getting the same result.')
        ).toBeVisible()
        expect(screen.queryByText(/Words the engine may change/)).toBeNull()
    })
})
