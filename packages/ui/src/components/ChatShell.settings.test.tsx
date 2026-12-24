import type { AcpClient } from '@saya/acp-client'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, MODES, scriptedSetup } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async () => undefined),
})

const host = (over: Partial<ChatHost> = {}): ChatHost => ({ openExternal: vi.fn(), ...over })

async function mount(
    over: Partial<ChatHost> = {},
    setup: { client: AcpClient } = scriptedSetup(),
    workspace: string | null = '/work/notes'
) {
    const h = host(over)
    const view = render(
        <ChatShell client={setup.client} workspace={workspace ?? undefined} host={h} />
    )
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    const root = () => view.container.querySelector('.saya-root')!
    return { ...view, ...setup, host: h, root }
}

const settings = () => screen.findByRole('dialog', { name: 'Settings' })
const openSettings = async () => {
    fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
    return within(await settings())
}
const goTo = (name: string) => userEvent.click(screen.getByRole('tab', { name }))

describe('Settings: opening', () => {
    it('opens from the shortcut, from More and from the engine menu, and closes again', async () => {
        await mount()
        const first = await openSettings()
        expect(first.getAllByRole('tab').map(t => t.textContent)).toEqual([
            'General',
            'Chats',
            'Shortcuts',
            'Instructions',
            'Engine',
            'About',
        ])
        await userEvent.click(first.getByRole('button', { name: 'Close settings' }))
        expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'More' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /^Settings/ }))
        expect(await settings()).toBeInTheDocument()
        await userEvent.keyboard('{Escape}')
        await userEvent.click(screen.getByRole('button', { name: 'Saya menu' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: /^Settings/ }))
        expect(await settings()).toBeInTheDocument()
    })
})

describe('Settings: General', () => {
    it('applies the theme at once and keeps it across a relaunch', async () => {
        const store = memory({})
        const first = await mount({ settings: store })
        expect(first.root()).not.toHaveAttribute('data-theme')
        const dialog = await openSettings()
        await userEvent.selectOptions(dialog.getByRole('combobox', { name: 'Theme' }), 'dark')
        expect(first.root()).toHaveAttribute('data-theme', 'dark')
        await waitFor(() =>
            expect(store.save).toHaveBeenLastCalledWith(expect.objectContaining({ theme: 'dark' }))
        )
        first.unmount()
        const saved = (vi.mocked(store.save).mock.calls as unknown[][]).at(-1)![0]
        const second = await mount({ settings: memory(saved) }, scriptedSetup())
        await waitFor(() => expect(second.root()).toHaveAttribute('data-theme', 'dark'))
    })

    it('ignores saved values that are not valid', async () => {
        const view = await mount({
            notify: vi.fn(),
            settings: memory({ theme: 'neon', notifications: 'yes' }),
        })
        expect(view.root()).not.toHaveAttribute('data-theme')
        const dialog = await openSettings()
        expect(dialog.getByRole('combobox', { name: 'Theme' })).toHaveValue('system')
        expect(dialog.getByRole('switch', { name: /Notifications/ })).toBeChecked()
    })

    it('stops native notifications when turned off, while the badge still counts', async () => {
        const notify = vi.fn()
        const setBadge = vi.fn()
        await mount(
            { notify, setBadge, settings: memory({ notifications: false }) },
            scriptedSetup(60)
        )
        await userEvent.type(
            screen.getByRole('combobox', { name: 'Message' }),
            'update the summary{Enter}'
        )
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'notes' }))
        await waitFor(() => expect(setBadge).toHaveBeenLastCalledWith(1))
        expect(notify).not.toHaveBeenCalled()
    })

    it('hides the notification switch when the host cannot notify', async () => {
        await mount()
        const dialog = await openSettings()
        expect(dialog.queryByRole('switch', { name: /Notifications/ })).toBeNull()
        expect(dialog.getByRole('switch', { name: /Reopen the last chat/ })).toBeChecked()
    })

    it('leaves the launch empty when reopening the last chat is off', async () => {
        const setup = scriptedSetup()
        await mount(
            {
                memory: memory({ recent: ['/work/notes'], lastSessionId: 'past-4' }),
                settings: memory({ restoreLastChat: false }),
            },
            setup,
            null
        )
        await waitFor(() => expect(storeFor(setup.client).getSnapshot().list.status).toBe('ready'))
        await new Promise(resolve => setTimeout(resolve, 50))
        expect(storeFor(setup.client).getSnapshot().activeId).toBeUndefined()
        expect(storeFor(setup.client).getSnapshot().workspace).toBe('')
    })
})

describe('Settings: Chats', () => {
    it('offers the engine modes and models once a chat is open, and new chats start with them', async () => {
        const store = memory({})
        const setup = scriptedSetup()
        await mount({ settings: store }, setup)
        const dialog = await openSettings()
        await goTo('Chats')
        expect(dialog.getByRole('combobox', { name: 'Permission mode' })).toBeDisabled()
        await userEvent.keyboard('{Escape}')
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), '/help{Enter}')
        await waitFor(() => expect(storeFor(setup.client).active()).toBeDefined())
        const again = await openSettings()
        await goTo('Chats')
        const mode = again.getByRole('combobox', { name: 'Permission mode' })
        expect([...within(mode).getAllByRole('option')].map(o => o.textContent)).toEqual([
            "The engine's choice",
            'Ask',
            'Accept edits',
            'Read only',
        ])
        await userEvent.selectOptions(mode, 'read-only')
        await userEvent.selectOptions(again.getByRole('combobox', { name: 'Model' }), 'saya-deep')
        await waitFor(() =>
            expect(store.save).toHaveBeenLastCalledWith(
                expect.objectContaining({ defaultMode: 'read-only', defaultModel: 'saya-deep' })
            )
        )
        await userEvent.keyboard('{Escape}')
        await userEvent.click(screen.getByRole('button', { name: 'New chat' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'notes' }))
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), '/help{Enter}')
        await waitFor(() => {
            const view = storeFor(setup.client).active()
            expect(view?.modes?.currentModeId).toBe('read-only')
            const model = view?.configOptions.find(o => o.id === 'model')
            expect(model?.type === 'select' && model.currentValue).toBe('saya-deep')
        })
    })

    it('never lists a bypass mode, and drops one found in saved settings', async () => {
        const setup = fakeSetup()
        setup.engine.on('session/new', () => ({
            sessionId: 's1',
            modes: {
                ...MODES,
                availableModes: [
                    ...MODES.availableModes,
                    { id: 'bypass', name: 'Bypass permissions' },
                ],
            },
            configOptions: [],
        }))
        await mount({ settings: memory({ defaultMode: 'bypass' }) }, setup)
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hello{Enter}')
        await waitFor(() => expect(storeFor(setup.client).active()).toBeDefined())
        const dialog = await openSettings()
        await goTo('Chats')
        const mode = dialog.getByRole('combobox', { name: 'Permission mode' })
        expect(mode).toHaveValue('')
        expect(within(mode).queryByRole('option', { name: /bypass/i })).toBeNull()
        expect(setup.engine.count('session/set_mode')).toBe(0)
    })
})

describe('Settings: Shortcuts and Engine', () => {
    it('lists the shortcuts read-only, including the new ones', async () => {
        await mount()
        const dialog = await openSettings()
        await goTo('Shortcuts')
        for (const keys of ['⇧⌘P', '⌘\\', '⌘,', '⌘K'])
            expect(dialog.getByText(keys, { selector: 'kbd' })).toBeInTheDocument()
        expect(dialog.queryByRole('textbox')).toBeNull()
    })

    it('shows the engine facts and its output as text, and restarts it on request', async () => {
        const restart = vi.fn()
        const engine = {
            info: vi.fn().mockResolvedValue({ path: '/Apps/SAYA.app/saya', args: ['acp'] }),
            diagnostics: vi.fn().mockResolvedValue({
                running: true,
                generation: 1,
                stderr: ['OPENAI_API_KEY=[redacted]', 'listening'],
                lastExit: null,
            }),
            restart,
        }
        await mount({ engine })
        const dialog = await openSettings()
        await goTo('Engine')
        expect(await dialog.findByText('/Apps/SAYA.app/saya')).toBeInTheDocument()
        expect(dialog.getByText('acp')).toBeInTheDocument()
        expect(dialog.getByText('playground')).toBeInTheDocument()
        expect(dialog.getByText('Running')).toBeInTheDocument()
        expect(dialog.getByText('Protocol')).toBeInTheDocument()
        const output = dialog.getByLabelText('Engine output')
        expect(output).toHaveTextContent('OPENAI_API_KEY=[redacted]')
        expect(output).toHaveTextContent('listening')
        await userEvent.click(dialog.getByRole('button', { name: 'Restart engine' }))
        expect(restart).toHaveBeenCalledTimes(1)
        expect(screen.queryByRole('dialog', { name: 'Settings' })).toBeNull()
    })

    it('has no restart button without an engine host', async () => {
        await mount()
        const dialog = await openSettings()
        await goTo('Engine')
        expect(dialog.queryByRole('button', { name: 'Restart engine' })).toBeNull()
    })
})
