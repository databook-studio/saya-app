import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, SILENT } from '../../test/fake-engine'
import { SPENDING, WIRE } from '../../test/spending-report'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

/** A chat with one message sent; the engine counts spending unless told otherwise. */
async function chat(offered = true) {
    const setup = fakeSetup()
    const { engine, client } = setup
    if (offered)
        engine.on('initialize', () => ({
            ...INIT,
            agentCapabilities: {
                ...INIT.agentCapabilities,
                _meta: {
                    saya: {
                        setup: { version: 3 },
                        team: { version: 1, maxBackground: 3 },
                        spending: SPENDING,
                    },
                },
            },
        }))
    let report: object = { ...WIRE, chat: { ...WIRE.today, amount: 0.9, unknownCalls: 0 } }
    engine.on('_saya/spending/get', () => report)
    engine.on('_saya/setup/plan', () => ({ planId: 'p1', changes: [] }))
    engine.on('_saya/setup/apply', () => ({ written: ['config.toml'] }))
    engine.on('session/prompt', () => SILENT)
    render(<ChatShell client={client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(client).getSnapshot().engine.state).toBe('ready'))
    const user = userEvent.setup()
    await user.type(screen.getByRole('textbox', { name: 'Message' }), 'go{Enter}')
    await waitFor(() => expect(engine.count('session/prompt')).toBe(1))
    const near = { kind: 'near', limit: 'day', amount: 5, spent: 4.1, estimated: true }
    return {
        ...setup,
        user,
        says: (change: object) => void (report = { ...report, ...change }),
        notice: (params: object = near) =>
            act(async () =>
                engine.send({
                    method: '_saya/spending/notice',
                    params: { sessionId: 's1', message: 'words', ...params },
                })
            ),
        stop: (spending: unknown = { limit: 'day', amount: 5, spent: 5.1 }) =>
            act(async () => {
                engine.chunk('s1', 'Partly done.')
                engine.chunk('s1', 'Paused: words the engine may change.')
                const saya = { stopped: { reason: 'cost', spending } }
                engine.reply('session/prompt', { stopReason: 'end_turn', _meta: { saya } })
            }),
    }
}

const NEAR = 'Close to the spending limit for today ($5.00). Part of what is spent is an estimate.'
const lines = () => screen.queryAllByText(NEAR)

describe('close to a spending limit', () => {
    it('one quiet line is said, once, and goes when dismissed', async () => {
        const { notice, user } = await chat()
        await notice()
        await notice()
        expect(lines()).toHaveLength(1)
        expect(lines()[0]!.closest('[role=status]')).not.toBeNull()
        expect(screen.queryByRole('dialog')).toBeNull()
        await user.click(screen.getByRole('button', { name: 'Dismiss' }))
        expect(lines()).toHaveLength(0)
    })

    it('waits while a dialog is open, and is said when it closes', async () => {
        const { notice, user } = await chat()
        await user.keyboard('{Meta>},{/Meta}')
        await screen.findByRole('dialog', { name: 'Settings' })
        await notice()
        expect(lines()).toHaveLength(0)
        await user.keyboard('{Escape}')
        await waitFor(() => expect(lines()).toHaveLength(1))
    })

    it('goes by itself once it no longer holds', async () => {
        const { notice, says, engine } = await chat()
        await notice()
        expect(lines()).toHaveLength(1)
        const day = { ...WIRE.limits.day, amount: 50, state: 'ok' }
        says({ limits: { ...WIRE.limits, day } })
        await act(async () => engine.reply('session/prompt', { stopReason: 'end_turn' }))
        await waitFor(() => expect(lines()).toHaveLength(0))
    })

    it('leads to the price of a model that cannot be counted', async () => {
        const { notice, user } = await chat()
        await notice({ kind: 'noPrice', provider: 'openai_compatible', model: 'new-model' })
        expect(
            screen.getByText(/SAYA does not know what new-model costs, so your spending limit/)
        ).toBeVisible()
        await user.click(screen.getByRole('button', { name: 'Enter its price' }))
        expect(await screen.findByRole('form', { name: 'Price of new-model' })).toBeVisible()
    })
})

describe('at a spending limit', () => {
    it('says which, leads to the setting and back, then goes on', async () => {
        const { stop, user, engine, says } = await chat()
        await stop()
        const said = await screen.findByText(/^SAYA paused: the spending limit for today/)
        expect(said).toHaveTextContent('$5.10 of $5.00 is spent. Nothing is lost')
        expect(screen.getByText('Partly done.')).toBeVisible()
        expect(screen.queryByText(/words the engine may change/)).toBeNull()

        const raise = screen.getByRole('button', { name: 'Raise the limit' })
        await user.click(raise)
        const form = within(await screen.findByRole('form', { name: 'Limit for each day' }))
        await waitFor(() => expect(form.getByRole('textbox')).toHaveFocus())
        // Going there raises nothing by itself.
        expect(engine.count('_saya/setup/plan')).toBe(0)
        await user.clear(form.getByRole('textbox'))
        await user.type(form.getByRole('textbox'), '10')
        says({ limits: { ...WIRE.limits, day: { ...WIRE.limits.day, amount: 10, state: 'ok' } } })
        await user.keyboard('{Enter}')
        await screen.findByText('The limit for each day is $10.00.')
        const plan = engine.received.find(f => f.method === '_saya/setup/plan')
        expect(plan?.params).toEqual({ spending: { limits: { day: 10 } } })
        await user.keyboard('{Escape}')
        await waitFor(() => expect(raise).toHaveFocus())

        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await waitFor(() => expect(engine.count('session/prompt')).toBe(2))
    })

    it('is said once when the engine’s own words come after its answer', async () => {
        const { stop, engine } = await chat()
        await stop()
        await screen.findByText(/^SAYA paused: the spending limit for today/)
        await act(async () =>
            engine.chunk('s1', 'Paused: the spending limit for today is reached.')
        )
        expect(screen.queryByText(/^Paused:/)).toBeNull()
        expect(screen.getByRole('button', { name: 'Raise the limit' })).toBeVisible()
        expect(screen.getByRole('button', { name: 'Continue' })).toBeVisible()
    })

    it('still says so when the engine names no limit it can read', async () => {
        const { stop, user } = await chat()
        await stop('odd')
        expect(await screen.findByText(/it reached the spending limit/)).toBeVisible()
        expect(screen.queryByRole('button', { name: 'Raise the limit' })).toBeNull()
        await user.keyboard('{Escape}')
    })
})

describe('a worker at a spending limit', () => {
    const worker = (status: string, more: object = {}) => ({
        method: '_saya/childSession',
        params: {
            sessionId: 's1',
            parentSessionId: 's1',
            childSessionId: 'w1',
            title: 'Read the notes',
            background: true,
            status,
            ...more,
        },
    })
    const card = async (engine: Awaited<ReturnType<typeof chat>>['engine'], more: object = {}) => {
        await act(async () => engine.send(worker('running')))
        await userEvent.click(screen.getByRole('button', { name: /^Team/ }))
        await act(async () => engine.send(worker('failed', more)))
        return screen.findByRole('listitem', { name: 'Read the notes' })
    }

    it('is said to have stopped for it, with the way to raise it', async () => {
        const { says, engine, user } = await chat()
        says({ limits: { ...WIRE.limits, day: { ...WIRE.limits.day, state: 'reached' } } })
        const shown = await card(engine)
        await waitFor(() =>
            expect(shown).toHaveTextContent('The spending limit for today is reached.')
        )
        expect(shown).toHaveTextContent('Stopped')
        expect(shown).not.toHaveTextContent('Failed')
        await user.click(within(shown).getByRole('button', { name: 'Raise the limit' }))
        expect(await screen.findByRole('form', { name: 'Limit for each day' })).toBeVisible()
    })

    it('is not guessed at when the engine names the limit itself', async () => {
        const { engine } = await chat()
        const spending = { limit: 'month', amount: 9, spent: 9 }
        const shown = await card(engine, { stopped: { reason: 'cost', spending } })
        expect(shown).toHaveTextContent('The spending limit for this month is reached.')
        expect(engine.count('_saya/spending/get')).toBe(0)
    })

    it('that failed for another reason is still a failure', async () => {
        const { engine } = await chat()
        const shown = await card(engine)
        await waitFor(() => expect(engine.count('_saya/spending/get')).toBe(1))
        expect(shown).toHaveTextContent('Failed')
        expect(shown).not.toHaveTextContent('spending limit')
    })
})

describe('what the chat cost', () => {
    it('is in the usage popover, with the limit for each chat', async () => {
        const { says, user, engine } = await chat()
        const own = { amount: 1, spent: 0.9, state: 'near', layer: 'user', editable: true }
        says({ limits: { ...WIRE.limits, chat: own } })
        await user.click(screen.getByRole('button', { name: 'Session usage' }))
        const box = await screen.findByRole('dialog', { name: 'Session usage' })
        await waitFor(() => expect(box).toHaveTextContent('Cost$0.90'))
        expect(box).toHaveTextContent('Limit for each chat$1.00')
        const asked = engine.received.find(f => f.method === '_saya/spending/get')
        expect(asked?.params).toEqual({ sessionId: 's1' })
    })
})

describe('an engine without spending limits', () => {
    it('shows none of it and is asked nothing', async () => {
        const { notice, stop, user, engine } = await chat(false)
        await notice()
        await stop()
        expect(lines()).toHaveLength(0)
        expect(screen.queryByRole('button', { name: 'Raise the limit' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Session usage' })).toBeNull()
        await user.keyboard('{Meta>},{/Meta}')
        await screen.findByRole('dialog', { name: 'Settings' })
        expect(screen.queryByRole('tab', { name: 'Spending' })).toBeNull()
        expect(engine.count('_saya/spending/get')).toBe(0)
    })
})
