import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, SILENT } from '../../test/fake-engine'
import { ChatShell } from '../components/ChatShell'
import type { ChatHost } from '../components/types'
import { storeFor } from '../state/hooks'
import type { UpdateCheck, UpdatesHost } from './types'

const OFFER: UpdateCheck = {
    configured: true,
    offer: { version: '0.1.1', notesUrl: 'https://saya.databookstudio.com/releases/v0.1.1/' },
}

const updatesHost = (check: UpdateCheck = OFFER) => ({
    check: vi.fn(async () => check),
    download: vi.fn(async () => undefined),
    install: vi.fn(async () => true),
})

const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async (_value: unknown) => undefined),
})

async function mount(updates: UpdatesHost, over: Partial<ChatHost> = {}, jobs: unknown[] = []) {
    const setup = fakeSetup({ questions: true })
    setup.engine.on('session/prompt', () => SILENT)
    setup.engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: {
            ...INIT.agentCapabilities,
            _meta: { saya: { jobs: { maxOutputBytes: 65536, maxJobs: 12, maxCommandChars: 200 } } },
        },
    }))
    setup.engine.on('_saya/jobs/list', () => ({ jobs }))
    const host: ChatHost = { openExternal: vi.fn(), updates, ...over }
    render(<ChatShell client={setup.client} workspace="/w" host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return { ...setup, host }
}

const banner = () => screen.findByRole('button', { name: 'Relaunch to update to 0.1.1' })
const open = async () => {
    await userEvent.click(await banner())
    return within(await screen.findByRole('dialog', { name: 'SAYA 0.1.1 is available' }))
}
const relaunch = (dialog: ReturnType<typeof within>) =>
    userEvent.click(dialog.getByRole('button', { name: 'Relaunch to update' }))
const say = (text: string) =>
    userEvent.type(screen.getByRole('combobox', { name: 'Message' }), `${text}{Enter}`)

afterEach(() => vi.useRealTimers())

describe('updates', () => {
    it('are offered but never fetched or installed without a click', async () => {
        const updates = updatesHost()
        await mount(updates)
        await banner()
        expect(updates.check).toHaveBeenCalledTimes(1)
        expect(updates.download).not.toHaveBeenCalled()
        expect(updates.install).not.toHaveBeenCalled()
    })

    it('say nothing when the app is current or cannot update', async () => {
        for (const state of [{ configured: true }, { configured: false }] as UpdateCheck[]) {
            const updates = updatesHost(state)
            await mount(updates)
            await waitFor(() => expect(updates.check).toHaveBeenCalled())
            expect(screen.queryByRole('button', { name: /Relaunch to update/ })).toBeNull()
        }
    })

    it('download, then install, once the user asks', async () => {
        const updates = updatesHost()
        const drafts = memory()
        await mount(updates, { drafts })
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'half a thought')
        await relaunch(await open())
        await waitFor(() => expect(updates.install).toHaveBeenCalledTimes(1))
        expect(updates.download).toHaveBeenCalledTimes(1)
        const written = JSON.stringify(drafts.save.mock.calls.at(-1)?.[0])
        expect(written).toContain('half a thought')
        expect(drafts.save.mock.invocationCallOrder.at(-1)!).toBeLessThan(
            updates.install.mock.invocationCallOrder[0]!
        )
    })

    it('open what changed only through the link confirmation', async () => {
        const { host } = await mount(updatesHost())
        const dialog = await open()
        await userEvent.click(dialog.getByRole('button', { name: 'What changed' }))
        expect(host.openExternal).not.toHaveBeenCalled()
        expect(
            await screen.findByText('https://saya.databookstudio.com/releases/v0.1.1/', {
                exact: false,
            })
        ).toBeInTheDocument()
    })

    it('wait for a chat that is working, and say so', async () => {
        const updates = updatesHost()
        await mount(updates)
        await say('go')
        const dialog = await open()
        expect(dialog.getByText('Waiting for a chat to finish.')).toBeInTheDocument()
        expect(dialog.getByRole('button', { name: 'Relaunch to update' })).toBeDisabled()
        expect(updates.download).not.toHaveBeenCalled()
    })

    it('wait for a question that needs an answer', async () => {
        const updates = updatesHost()
        const { engine } = await mount(updates)
        await say('go')
        await waitFor(() => expect(engine.count('session/prompt')).toBe(1))
        act(() =>
            engine.send({
                id: 'q1',
                method: '_saya/askUser',
                params: {
                    sessionId: 's1',
                    question: 'Which?',
                    options: [{ label: 'A', description: '' }],
                    allowFreeText: true,
                },
            })
        )
        const dialog = await open()
        expect(dialog.getByText('Waiting for your answer in a chat.')).toBeInTheDocument()
    })

    it('wait for a background command', async () => {
        const updates = updatesHost()
        const running = {
            id: 's1:1',
            command: 'npm run dev',
            status: 'running',
            startedAt: '2026-12-13T09:41:02Z',
        }
        const { client } = await mount(updates, {}, [running])
        await act(async () => void (await storeFor(client).newSession()))
        const dialog = await open()
        await relaunch(dialog)
        expect(
            await dialog.findByText('Waiting for a background command to finish.')
        ).toBeInTheDocument()
        expect(updates.download).not.toHaveBeenCalled()
    })

    it('do not install when something started while downloading', async () => {
        let finish = () => {}
        const updates = updatesHost()
        updates.download.mockImplementation(
            () => new Promise<undefined>(resolve => (finish = () => resolve(undefined)))
        )
        await mount(updates)
        await relaunch(await open())
        expect(await screen.findByText('Downloading…')).toBeInTheDocument()
        await userEvent.keyboard('{Escape}')
        await say('go')
        await act(async () => finish())
        expect(updates.install).not.toHaveBeenCalled()
        expect((await open()).getByText('Waiting for a chat to finish.')).toBeInTheDocument()
    })

    it('say when the download fails, and change nothing', async () => {
        const updates = updatesHost()
        updates.download.mockRejectedValue(new Error('bad signature'))
        await mount(updates)
        const dialog = await open()
        await relaunch(dialog)
        expect(await dialog.findByRole('alert')).toHaveTextContent(
            'The update could not be downloaded and verified. Nothing was changed.'
        )
        expect(updates.install).not.toHaveBeenCalled()
    })

    it('stay ready when the user keeps a terminal that is still working', async () => {
        const updates = updatesHost()
        updates.install.mockResolvedValue(false)
        const restart = vi.fn()
        await mount(updates, { engine: { restart, info: async () => null } as never })
        const dialog = await open()
        await relaunch(dialog)
        await waitFor(() => expect(updates.install).toHaveBeenCalled())
        await waitFor(() =>
            expect(dialog.getByRole('button', { name: 'Relaunch to update' })).toBeEnabled()
        )
        expect(dialog.queryByText('Installing…')).not.toBeInTheDocument()
        expect(dialog.queryByRole('alert')).not.toBeInTheDocument()
        expect(restart).not.toHaveBeenCalled()
    })

    it('say that a terminal at work is asked about first', async () => {
        await mount(updatesHost())
        expect(
            (await open()).getByText(/If a terminal is running a program, SAYA asks first\./)
        ).toBeInTheDocument()
    })

    it('start the engine again when installing fails', async () => {
        const updates = updatesHost()
        updates.install.mockRejectedValue(new Error('read-only disk'))
        const restart = vi.fn()
        await mount(updates, { engine: { restart, info: async () => null } as never })
        const dialog = await open()
        await relaunch(dialog)
        expect(await dialog.findByRole('alert')).toHaveTextContent(
            'The update could not be installed. Nothing was changed.'
        )
        expect(restart).toHaveBeenCalled()
    })

    it('are checked again once a day', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true })
        const updates = updatesHost({ configured: true })
        await mount(updates)
        await waitFor(() => expect(updates.check).toHaveBeenCalledTimes(1))
        await act(async () => void (await vi.advanceTimersByTimeAsync(24 * 60 * 60 * 1000)))
        expect(updates.check).toHaveBeenCalledTimes(2)
    })

    it('are not checked when switched off', async () => {
        const updates = updatesHost()
        await mount(updates, { settings: memory({ checkUpdates: false }) })
        await act(async () => void (await new Promise(resolve => setTimeout(resolve, 50))))
        expect(updates.check).not.toHaveBeenCalled()
    })

    it('have a switch in Settings that says what is sent', async () => {
        const settings = memory()
        await mount(updatesHost({ configured: true }), { settings })
        fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        await userEvent.click(dialog.getByRole('tab', { name: 'About' }))
        const toggle = dialog.getByRole('switch', { name: /Check for updates/ })
        expect(toggle).toBeChecked()
        expect(dialog.getByText(/your IP address/)).toBeInTheDocument()
        await userEvent.click(toggle)
        expect(settings.save).toHaveBeenLastCalledWith(
            expect.objectContaining({ checkUpdates: false })
        )
    })
})
