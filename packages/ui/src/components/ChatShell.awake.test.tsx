import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async () => undefined),
})

async function mount(over: Partial<ChatHost> = {}) {
    const setup = fakeSetup()
    setup.engine.on('session/prompt', () => SILENT)
    const host: ChatHost = { openExternal: vi.fn(), ...over }
    render(<ChatShell client={setup.client} workspace="/w" host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return setup
}

const say = (text: string) =>
    userEvent.type(screen.getByRole('combobox', { name: 'Message' }), `${text}{Enter}`)

describe('ChatShell: keep awake', () => {
    it('asks the host to keep the Mac awake while a chat runs and to stop when it ends', async () => {
        const keepAwake = vi.fn()
        const setup = await mount({ keepAwake })
        await say('go')
        await waitFor(() => expect(keepAwake).toHaveBeenLastCalledWith(true))
        const prompt = setup.engine.received.find(f => f.method === 'session/prompt')
        setup.engine.send({ id: prompt?.id, result: { stopReason: 'end_turn' } })
        await waitFor(() => expect(keepAwake).toHaveBeenLastCalledWith(false))
        expect(keepAwake.mock.calls).toEqual([[true], [false]])
    })

    it('does not hold the Mac awake when the saved setting is off', async () => {
        const keepAwake = vi.fn()
        const setup = await mount({ keepAwake, settings: memory({ keepAwake: false }) })
        await say('go')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        expect(keepAwake).not.toHaveBeenCalledWith(true)
    })

    it('offers the setting, on by default, only when the host can do it', async () => {
        await mount({ keepAwake: vi.fn() })
        fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        expect(
            dialog.getByRole('switch', { name: /Keep the Mac awake while a chat runs/ })
        ).toBeChecked()
    })

    it('hides the setting without host support', async () => {
        await mount()
        fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
        const dialog = within(await screen.findByRole('dialog', { name: 'Settings' }))
        expect(dialog.queryByRole('switch', { name: /Keep the Mac awake/ })).toBeNull()
    })
})
