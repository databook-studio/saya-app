import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeSetup, INIT, MODES } from '../../test/fake-engine'
import type { GitWriteHost } from '../panel/host-types'
import { storeFor } from '../state/hooks'
import { ChatShell } from './ChatShell'
import type { ChatHost } from './types'

const MODES4 = {
    currentModeId: 'ask',
    availableModes: [...MODES.availableModes, { id: 'plan', name: 'Plan' }],
}
const sel = (id: string, current: string, values: string[], category = 'model') => ({
    id,
    name: id,
    category,
    type: 'select',
    currentValue: current,
    options: values.map(v => ({ value: v, name: v })),
})

/** An engine that offers profiles, live models with facts and an effort for a reasoning model. */
function engine(refuse?: string) {
    const setup = fakeSetup()
    const now = { profile: 'deep', model: 'v/deep-model', effort: 'adaptive' }
    let mode = 'ask'
    const options = () => [
        sel('profile', now.profile, ['deep', 'fast']),
        sel('model', now.model, ['v/deep-model', 'v/fast-model']),
        ...(now.model === 'v/deep-model'
            ? [sel('effort', now.effort, ['adaptive', 'low', 'medium', 'high'], 'thought_level')]
            : []),
    ]
    setup.engine.on('initialize', () => ({
        ...INIT,
        agentCapabilities: {
            ...INIT.agentCapabilities,
            _meta: { saya: { setup: { version: 2 }, phaseModels: { version: 1 } } },
        },
    }))
    setup.engine.on('_saya/setup/profiles', () => ({
        profiles: [
            {
                name: 'deep',
                provider: 'openrouter',
                model: 'v/deep-model',
                layer: 'user',
                editable: true,
                usable: true,
            },
            {
                name: 'fast',
                provider: 'openrouter',
                model: 'v/fast-model',
                layer: 'user',
                editable: true,
                usable: true,
            },
        ],
        roles: { build: { profile: 'deep', layer: 'user', editable: true } },
    }))
    setup.engine.on('_saya/setup/status', () => ({
        configured: true,
        provider: 'openrouter',
        model: 'v/deep-model',
        keySource: 'env',
        problems: [],
    }))
    setup.engine.on('_saya/setup/models', () => ({
        live: true,
        models: [
            { id: 'v/deep-model', source: 'live', reasoning: true, contextWindow: 200_000 },
            { id: 'v/fast-model', source: 'live', contextWindow: 128_000 },
        ],
    }))
    setup.engine.on('session/new', () => ({
        sessionId: 's1',
        modes: { ...MODES4, currentModeId: mode },
        configOptions: options(),
    }))
    setup.engine.on('session/set_mode', p => {
        mode = p.modeId as string
        return {}
    })
    setup.engine.on('session/set_config_option', p => {
        if (p.configId === refuse) throw { code: -32602, message: `The engine refused ${refuse}.` }
        now[p.configId as keyof typeof now] = p.value as string
        return { configOptions: options() }
    })
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    return setup
}

const write = (over: Partial<GitWriteHost> = {}): GitWriteHost => {
    let branch = 'main'
    return {
        branch: vi.fn(async () => branch),
        branches: vi.fn(async () => ['main', 'topic']),
        switchBranch: vi.fn(async (_c: string, b: string) => (branch = b)),
        newBranch: vi.fn(),
        ...over,
    } as unknown as GitWriteHost
}

async function mount(setup: ReturnType<typeof engine>, over: Partial<ChatHost> = {}) {
    const host: ChatHost = {
        openExternal: vi.fn(),
        requestWorkspace: vi.fn(async () => true),
        memory: {
            load: vi.fn(async () => ({ recent: ['/w/notes', '/w/site'] })),
            save: vi.fn(async () => undefined),
        },
        git: { status: vi.fn(), diff: vi.fn(), write: write() } as unknown as ChatHost['git'],
        ...over,
    } as ChatHost
    render(<ChatShell client={setup.client} workspace="/w/notes" host={host} />)
    await waitFor(() => expect(storeFor(setup.client).getSnapshot().engine.state).toBe('ready'))
    return host
}

const sent = (setup: ReturnType<typeof engine>) =>
    setup.engine.received
        .filter(f =>
            [
                'session/new',
                'session/set_config_option',
                'session/set_mode',
                'session/prompt',
            ].includes(f.method as string)
        )
        .map(f =>
            f.method === 'session/set_config_option'
                ? `${(f.params as { configId: string }).configId}=${(f.params as { value: string }).value}`
                : (f.method as string).replace('session/', '')
        )

describe('ChatShell: the composer bar before the first message', () => {
    it('shows model, effort, folder, branch and mode on a new chat without opening a session', async () => {
        const setup = engine()
        await mount(setup)
        expect(
            await screen.findByRole('button', { name: 'Model: deep · deep-model' })
        ).toBeInTheDocument()
        expect(await screen.findByRole('combobox', { name: 'Reasoning effort' })).toHaveValue(
            'adaptive'
        )
        expect(screen.getByRole('button', { name: 'Folder: notes' })).toBeInTheDocument()
        expect(await screen.findByRole('button', { name: 'Branch: main' })).toBeInTheDocument()
        expect(screen.getByRole('combobox', { name: 'Mode' })).toHaveValue('ask')
        expect(setup.engine.count('session/new')).toBe(0)
    })

    it('holds the choices, then applies them in order before sending the first message', async () => {
        const setup = engine()
        await mount(setup)
        await userEvent.selectOptions(
            await screen.findByRole('combobox', { name: 'Reasoning effort' }),
            'high'
        )
        await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Mode' }), 'read-only')
        expect(setup.engine.count('session/new')).toBe(0)
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hello{Enter}')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        expect(sent(setup)).toEqual(['new', 'effort=high', 'set_mode', 'prompt'])
        expect(
            (
                setup.engine.received.find(f => f.method === 'session/set_mode')?.params as {
                    modeId: string
                }
            ).modeId
        ).toBe('read-only')
    })

    it('a model that does not reason drops the effort choice and its select', async () => {
        const setup = engine()
        await mount(setup)
        await userEvent.selectOptions(
            await screen.findByRole('combobox', { name: 'Reasoning effort' }),
            'high'
        )
        await userEvent.click(screen.getByRole('button', { name: /^Model:/ }))
        await userEvent.click(await screen.findByRole('option', { name: /fast-model/ }))
        await waitFor(() =>
            expect(screen.queryByRole('combobox', { name: 'Reasoning effort' })).toBeNull()
        )
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hi{Enter}')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        expect(sent(setup)).toEqual(['new', 'model=v/fast-model', 'prompt'])
    })

    it('shows the engine refusal and does not send the message', async () => {
        const setup = engine('effort')
        await mount(setup)
        await userEvent.selectOptions(
            await screen.findByRole('combobox', { name: 'Reasoning effort' }),
            'low'
        )
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hello{Enter}')
        expect(await screen.findByText(/The engine refused effort\./)).toBeInTheDocument()
        expect(setup.engine.count('session/prompt')).toBe(0)
    })

    it('the folder menu switches the new chat to another recent folder', async () => {
        const setup = engine()
        await mount(setup)
        await userEvent.click(await screen.findByRole('button', { name: 'Folder: notes' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'site' }))
        expect(await screen.findByRole('button', { name: 'Folder: site' })).toBeInTheDocument()
        expect(storeFor(setup.client).getSnapshot().workspace).toBe('/w/site')
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hi{Enter}')
        await waitFor(() => expect(setup.engine.count('session/new')).toBe(1))
        expect(
            (setup.engine.received.find(f => f.method === 'session/new')?.params as { cwd: string })
                .cwd
        ).toBe('/w/site')
    })

    it('the branch menu switches the branch through the host', async () => {
        const setup = engine()
        const host = await mount(setup)
        await userEvent.click(await screen.findByRole('button', { name: 'Branch: main' }))
        await userEvent.click(await screen.findByRole('menuitem', { name: 'topic' }))
        expect(host.git?.write?.switchBranch).toHaveBeenCalledWith('/w/notes', 'topic')
        expect(await screen.findByRole('button', { name: 'Branch: topic' })).toBeInTheDocument()
    })

    it('a started chat names its folder without a menu and keeps the model and mode controls', async () => {
        const setup = engine()
        await mount(setup)
        await userEvent.type(screen.getByRole('combobox', { name: 'Message' }), 'hello{Enter}')
        await waitFor(() => expect(setup.engine.count('session/prompt')).toBe(1))
        const bar = document.querySelector('.saya-footer') as HTMLElement
        expect(within(bar).queryByRole('button', { name: /Folder/ })).toBeNull()
        expect(within(bar).getByText('notes').closest('[title]')).toHaveAttribute(
            'title',
            'A chat stays in its folder'
        )
        expect(screen.getByRole('button', { name: /^Model:/ })).toBeInTheDocument()
        expect(within(bar).getByRole('combobox', { name: 'Mode' })).toBeInTheDocument()
    })
})
