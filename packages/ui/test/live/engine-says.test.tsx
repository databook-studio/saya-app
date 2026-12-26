import { resolve } from 'node:path'
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startEngine, type LiveEngine } from '../../../acp-client/test/live/engine'
import {
    startProvider,
    type FakeProvider,
    type Step,
} from '../../../acp-client/test/support/fake-provider'
import { ChatShell } from '../../src/components/ChatShell'
import { storeFor } from '../../src/state/hooks'
import { workbook } from './workbook'

/**
 * What the app shows of an engine's own words, against a real one: `SAYA_BIN=/path/to/saya npm
 * run test:live --workspace @saya/ui`. Throwaway home, a scripted model on the loopback
 * interface, no key. An engine that does not say it skips.
 */
const bin = process.env.SAYA_BIN
const server = resolve('../acp-client/test/support/fake-mcp.mjs')
const WAIT = { timeout: 45_000 }

describe.skipIf(!bin)('live: what the engine says, as the app shows it (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    const steps: Step[] = []

    beforeEach(async () => {
        steps.length = 0
        provider = await startProvider(steps)
        engine = startEngine(bin as string, 'engine-says', {
            modelBaseUrl: provider.baseUrl,
            spendingNotices: true,
        })
        await engine.client.initialize()
    })
    afterEach(async () => {
        cleanup()
        await engine?.stop()
        await provider?.stop()
    })

    const says = () => engine.client.capabilities?.saya.mcp?.config?.cancelTest === true
    const apply = async (what: Parameters<typeof engine.client.saya.setup.plan>[0]) => {
        const { setup } = engine.client.saya
        await setup.apply((await setup.plan(what)).planId)
    }
    const serve = (delay: number) =>
        apply({ mcp: [{ name: 'notes', command: process.execPath, args: [server, `${delay}`] }] })
    async function shell() {
        const { client, workspace } = engine
        const host = {
            openExternal: vi.fn(),
            providerKeys: { store: vi.fn(), remove: vi.fn() },
        }
        const drawn = render(<ChatShell client={client} workspace={workspace} host={host} />)
        await waitFor(() => expect(storeFor(client).getSnapshot().engine.state).toBe('ready'), WAIT)
        return drawn
    }
    const send = async (text: string, ...next: Step[]) => {
        steps.push(...next)
        await userEvent.type(screen.getByRole('textbox', { name: 'Message' }), `${text}{Enter}`)
    }
    const press = async (name: string | RegExp) =>
        userEvent.click(await screen.findByRole('button', { name }, WAIT))

    it('a server that joined later is said, then used and asked about by name', async ctx => {
        if (!says()) ctx.skip()
        await serve(9000)
        await shell()
        await send('first', { text: 'one' })
        await screen.findByText(/The MCP server notes is still starting/, {}, WAIT)
        await screen.findByText(/The MCP server notes is ready\. SAYA can use its tool/, {}, WAIT)
        await send('second', { tool: 'mcp__notes__hello', args: {} }, { text: 'two' })
        const card = await screen.findByRole('alertdialog', {}, WAIT)
        expect(screen.queryByText(/notes is ready/)).toBeNull()
        expect(card).toHaveTextContent('SAYA wants to use “hello” of the MCP server notes.')
        expect(card).toHaveTextContent('Goes toA program on this computer')
        expect(card).toHaveTextContent('The server calls it“Say hello”')
        expect(card.querySelector('pre')).toBeNull()
        await press('Reject')
        const call = await screen.findByRole('article', { name: 'Tool call: hello (notes)' }, WAIT)
        await waitFor(() => expect(call).toHaveTextContent('You said no'), WAIT)
        // The same in the chat that is read back from the engine.
        const store = storeFor(engine.client)
        await waitFor(() => expect(store.active()?.turn.status).toBe('idle'), WAIT)
        await act(() => store.openAgain(store.getSnapshot().activeId!))
        await waitFor(
            () =>
                expect(
                    screen.getByRole('article', { name: 'Tool call: hello (notes)' })
                ).toHaveTextContent(/You said no$/),
            WAIT
        )
    }, 90_000)

    it('a server that never answers is said to have run out of time', async ctx => {
        if (!says()) ctx.skip()
        await serve(600_000)
        await shell()
        await send('first', { text: 'one' })
        await screen.findByText(/The MCP server notes is still starting/, {}, WAIT)
        const said = await screen.findByText(/notes did not answer in time/, {}, WAIT)
        expect(within(said).getByRole('button', { name: 'Test it in Settings' })).toBeVisible()
        await send('second', { text: 'two' })
        await waitFor(() => expect(screen.queryByText(/did not answer in time/)).toBeNull(), WAIT)
        await screen.findByText('two', {}, WAIT)
        expect(screen.queryByText(/did not answer in time/)).toBeNull()
    }, 90_000)

    it('a helper cut off by a limit is so everywhere, and after the chat is read back', async ctx => {
        if (!says()) ctx.skip()
        await apply({ spending: { limits: { chat: 1 } } })
        const drawn = await shell()
        const args = {
            description: 'Check the sheet',
            prompt: 'List the files and report.',
            subagent_type: 'explore',
        }
        await send(
            'Use a helper to check the sheet',
            { tool: 'helpers', args },
            { tool: 'list', args: { path: '.' }, cost: 1.2 }
        )
        const PAUSED = /^SAYA paused: the spending limit for this chat is reached/
        await screen.findByText(PAUSED, {}, WAIT)
        const everywhere = async () => {
            expect(screen.getAllByText(PAUSED)).toHaveLength(1)
            expect(screen.queryByText(/^Paused:/)).toBeNull()
            expect(screen.getByRole('button', { name: 'Raise the limit' })).toBeVisible()
            expect(screen.getByRole('button', { name: 'Continue' })).toBeVisible()
            const row = await screen.findByRole('button', { name: /^Check the sheet/ }, WAIT)
            expect(within(row).getByRole('img')).toHaveAccessibleName(
                'Worker paused: the spending limit for this chat is reached'
            )
            return row
        }
        await userEvent.click(await everywhere())
        const words = /It stopped before it was done: the spending limit for this chat is reached/
        await screen.findByText(words, {}, WAIT)
        drawn.unmount()
        await engine.restart()
        await shell()
        await press(/^Check the sheet/)
        await screen.findByText(words, {}, WAIT)
        await press('Back to the parent chat')
        await screen.findByText(PAUSED, {}, WAIT)
        await everywhere()
        expect(screen.getByRole('article', { name: /Check the sheet/ })).toBeVisible()
    }, 90_000)

    it('names the sheet and the cell of a workbook it could not read in full', async ctx => {
        if (!says()) ctx.skip()
        await shell()
        const made = new File([new Uint8Array(workbook('Forecast'))], 'book.xlsx')
        await userEvent.upload(screen.getByLabelText('Choose files'), made)
        await screen.findByRole('list', { name: 'Attached files' }, WAIT)
        await send('read it', { text: 'read' })
        const group = await screen.findByRole('group', { name: 'Not read in full' }, WAIT)
        expect(group).toHaveTextContent('Sheet Forecast, B2: 1 formula has no result saved')
        const list = screen.getByRole('list', { name: 'Documents in this message' })
        expect(list).not.toHaveTextContent('part')
    }, 90_000)
})
