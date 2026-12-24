import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost, TrayAction, TrayHost } from './types'

function fakeTray() {
    let handler: ((action: TrayAction) => void) | undefined
    const tray: TrayHost = {
        setState: vi.fn(),
        setVisible: vi.fn(),
        onAction: vi.fn(h => {
            handler = h
            return () => undefined
        }),
    }
    return { tray, fire: (action: TrayAction) => handler?.(action) }
}

async function mount(tray: TrayHost, settings?: unknown) {
    const setup = fakeSetup()
    setup.engine.on('session/prompt', () => SILENT)
    const host: ChatHost = {
        openExternal: vi.fn(),
        tray,
        ...(settings === undefined
            ? {}
            : {
                  settings: {
                      load: vi.fn(async () => settings),
                      save: vi.fn(async () => undefined),
                  },
              }),
    }
    render(<ChatShell client={setup.client} workspace="/w" host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return setup
}

const say = (text: string) =>
    userEvent.type(screen.getByRole('combobox', { name: 'Message' }), `${text}{Enter}`)

describe('ChatShell: menu-bar icon', () => {
    it('shows idle, then running while a chat runs, then idle again', async () => {
        const { tray } = fakeTray()
        const setup = await mount(tray)
        expect(tray.setState).toHaveBeenLastCalledWith('idle')
        await say('go')
        await waitFor(() => expect(tray.setState).toHaveBeenLastCalledWith('running'))
        const prompt = setup.engine.received.find(f => f.method === 'session/prompt')
        setup.engine.send({ id: prompt?.id, result: { stopReason: 'end_turn' } })
        await waitFor(() => expect(tray.setState).toHaveBeenLastCalledWith('idle'))
    })

    it('stops every running chat once the user confirms in the app', async () => {
        const { tray, fire } = fakeTray()
        const setup = await mount(tray)
        await say('go')
        await waitFor(() => expect(tray.setState).toHaveBeenLastCalledWith('running'))
        fire('stop-all')
        expect(await screen.findByText('Stop all running chats?')).toBeInTheDocument()
        expect(setup.engine.count('session/cancel')).toBe(0)
        await userEvent.click(screen.getByRole('button', { name: 'Stop 1 chat' }))
        await waitFor(() => expect(setup.engine.count('session/cancel')).toBe(1))
    })

    it('hides the icon when the saved setting says so', async () => {
        const { tray } = fakeTray()
        await mount(tray, { menuBarIcon: false })
        await waitFor(() => expect(tray.setVisible).toHaveBeenLastCalledWith(false))
    })
})
