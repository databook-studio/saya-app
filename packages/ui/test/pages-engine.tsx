import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, vi } from 'vitest'
import { ChatShell } from '../src/components/ChatShell'
import type { ChatHost } from '../src/components/types'
import { fakeSetup, INIT, MODES, type FakeEngine } from './fake-engine'

export const messageBox = () => screen.getByRole('combobox', { name: 'Message' })

/** A shell over a fake engine that advertises `saya`, with one chat already opened. */
export async function openShell(
    saya: Record<string, unknown>,
    wire: (engine: FakeEngine) => void = () => undefined,
    host: Partial<ChatHost> = {},
    { chat = true }: { chat?: boolean } = {}
) {
    const setup = fakeSetup()
    setup.engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: { ...INIT.agentCapabilities, _meta: { saya } },
    }))
    setup.engine.on('session/new', () => ({ sessionId: 's1', modes: MODES, configOptions: [] }))
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    wire(setup.engine)
    const full: ChatHost = { openExternal: vi.fn(), ...host }
    render(<ChatShell client={setup.client} workspace="/w" host={full} />)
    await waitFor(() => expect(messageBox()).toBeEnabled())
    if (chat) {
        await userEvent.type(messageBox(), 'hello{Enter}')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        await waitFor(() => expect(messageBox()).toHaveValue(''))
    }
    return { ...setup, host: full }
}

export const openSettings = () => fireEvent.keyDown(window, { code: 'Comma', metaKey: true })
