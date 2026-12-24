import { render, screen, waitFor } from '@testing-library/react'
import { expect, vi } from 'vitest'
import { ChatShell } from '../src/components/ChatShell'
import type { ChatHost } from '../src/components/types'
import type { ChatFolderHost } from '../src/state/chat-folders'
import { storeFor } from '../src/state/hooks'
import { fakeSetup, MODES } from './fake-engine'

export const ROOT = '/data/app/chats'
export const FOLDER = `${ROOT}/2026-01-02-0a1b2c3d`

export const memory = (initial: unknown = {}) => ({
    load: vi.fn(async () => initial),
    save: vi.fn(async () => undefined),
})

export function folders(over: Partial<ChatFolderHost> = {}): ChatFolderHost {
    return {
        root: vi.fn(async () => ROOT),
        create: vi.fn(async () => FOLDER),
        open: vi.fn(async () => false),
        save: vi.fn(async () => null),
        remove: vi.fn(async () => 'deleted' as const),
        ...over,
    }
}

export function engine(mode = 'ask', image = false) {
    const setup = fakeSetup()
    let current = mode
    const modes = () => ({
        currentModeId: current,
        availableModes: [
            ...MODES.availableModes,
            { id: 'bypass', name: 'Bypass', dangerous: true },
        ],
    })
    setup.engine.on('initialize', () => ({
        protocolVersion: 1,
        agentInfo: { name: 'saya', version: '0.5.11' },
        authMethods: [],
        agentCapabilities: {
            loadSession: true,
            promptCapabilities: { image },
            sessionCapabilities: { close: {}, list: {} },
            _meta: { saya: { bypass: { allowed: true }, review: { version: 1 } } },
        },
    }))
    setup.engine.on('session/new', () => ({ sessionId: 's1', modes: modes(), configOptions: [] }))
    setup.engine.on('session/set_mode', p => {
        current = p.modeId as string
        return {}
    })
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    setup.engine.on('session/close', () => ({}))
    return setup
}

export const listed = (setup: ReturnType<typeof engine>, ...rows: [string, string, string][]) =>
    setup.engine.on('session/list', () => ({
        sessions: rows.map(([sessionId, cwd, title]) => ({ sessionId, cwd, title })),
    }))

export async function mount(setup: ReturnType<typeof engine>, over: Partial<ChatHost> = {}) {
    const host: ChatHost = {
        openExternal: vi.fn(),
        chatFolders: folders(),
        gitBranch: vi.fn(async () => 'main'),
        requestWorkspace: vi.fn(async () => true),
        revealPath: vi.fn(),
        ...over,
    }
    render(<ChatShell client={setup.client} host={host} />)
    const store = storeFor(setup.client)
    await waitFor(() => expect(store.getSnapshot().engine.state).toBe('ready'))
    await waitFor(() => expect(store.getSnapshot().chatsRoot).toBe(ROOT))
    return { host, store, chats: host.chatFolders as ChatFolderHost }
}

export const box = () => screen.findByRole('combobox', { name: 'Message' })
export const sidebar = () => screen.getByRole('navigation', { name: 'Sessions' })
export const sent = (setup: ReturnType<typeof engine>, method: string) =>
    setup.engine.received
        .filter(f => f.method === method)
        .map(f => f.params as Record<string, string>)
