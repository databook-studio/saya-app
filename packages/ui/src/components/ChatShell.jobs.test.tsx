import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT } from '../../test/fake-engine'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'

const advertising = {
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: { saya: { jobs: { maxOutputBytes: 65536, maxJobs: 12, maxCommandChars: 200 } } },
    },
}

async function mount(advertise: boolean) {
    const setup = fakeSetup()
    if (advertise) setup.engine.on('initialize', () => advertising)
    setup.engine.on('_saya/jobs/list', () => ({
        jobs: [
            {
                id: 's1:1',
                command: 'npm run dev',
                status: 'running',
                startedAt: '2026-12-13T09:41:02Z',
            },
        ],
    }))
    render(<ChatShell client={setup.client} workspace="/work" host={{ openExternal: vi.fn() }} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    await act(async () => void (await storeFor(setup.client).newSession()))
    return setup
}

const togglePanel = () => fireEvent.keyDown(window, { code: 'KeyB', metaKey: true, altKey: true })
const shortcut = () => fireEvent.keyDown(window, { code: 'KeyJ', metaKey: true, shiftKey: true })

describe('ChatShell: the Jobs pane', () => {
    it('opens from its shortcut and lists the chat’s jobs', async () => {
        const { engine } = await mount(true)
        shortcut()
        const panel = await screen.findByRole('complementary', { name: 'Side panel' })
        expect(await within(panel).findByText('npm run dev')).toBeInTheDocument()
        expect(engine.received.find(f => f.method === '_saya/jobs/list')?.params).toEqual({
            sessionId: 's1',
        })
    })

    it('is offered in the launcher, with its shortcut', async () => {
        await mount(true)
        togglePanel()
        const row = await screen.findByRole('button', { name: /Jobs/ })
        expect(row).toHaveTextContent('⇧⌘J')
    })

    it('is listed in the keyboard shortcuts dialog', async () => {
        await mount(true)
        fireEvent.keyDown(window, { code: 'Slash', metaKey: true })
        const dialog = await screen.findByRole('dialog')
        expect(within(dialog).getByText('Open jobs')).toBeInTheDocument()
        expect(within(dialog).getByText('⇧⌘J')).toBeInTheDocument()
    })

    it('does not exist when the engine did not advertise jobs', async () => {
        const { engine } = await mount(false)
        shortcut()
        togglePanel()
        await screen.findByRole('list', { name: 'Panes' })
        expect(screen.queryByRole('button', { name: /Jobs/ })).toBeNull()
        expect(engine.count('_saya/jobs/list')).toBe(0)
    })
})
