import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RpcError } from '@saya/acp-client'
import { describe, expect, it, vi } from 'vitest'
import { SetupFlow } from './SetupFlow'
import type { SetupApi } from './types'

const FAKE_KEY = 'fake-test-key-0000-not-real'

const PROVIDERS = [
    {
        id: 'ollama',
        name: 'Ollama',
        needsBaseUrl: false,
        defaultModel: 'llama3',
        models: ['llama3'],
    },
    {
        id: 'openai',
        name: 'OpenAI',
        needsBaseUrl: false,
        defaultModel: 'gpt-x',
        keyEnvVar: 'OPENAI_API_KEY',
    },
    {
        id: 'openai_compatible',
        name: 'OpenAI-compatible endpoint',
        needsBaseUrl: true,
        defaultModel: 'm',
    },
]

const PLAN = {
    planId: 'plan-1',
    file: '/home/u/.config/saya/config.toml',
    created: false,
    changes: [
        { path: 'ai.provider', before: 'openai', after: 'anthropic' },
        { path: 'ai.model', before: 'old', after: 'claude-x' },
        { path: 'ai.base_url', before: 'https://old.example/v1', after: null },
        { path: 'ai.api_key', after: '{ keyring = "anthropic" }' },
    ],
}

const rpc = (code: number, message: string) => new RpcError('_saya/setup/x', code, message)

function api(over: Partial<SetupApi> = {}): SetupApi {
    return {
        status: vi.fn(async () => ({
            configured: false,
            keySource: 'none' as const,
            problems: [],
        })),
        providers: vi.fn(async () => PROVIDERS),
        plan: vi.fn(async () => PLAN),
        apply: vi.fn(async () => ({ written: [PLAN.file] })),
        probe: vi.fn(async () => ({ ok: true, message: 'fine' })),
        ...over,
    }
}

function mount(a: SetupApi = api(), startAt?: 'test') {
    const keys = { store: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) }
    const props = { onSaved: vi.fn(), onDone: vi.fn(), onSkip: vi.fn(), onChange: vi.fn() }
    render(<SetupFlow api={a} keys={keys} startAt={startAt} {...props} />)
    return { api: a, keys, props }
}

const NAMES: Record<string, string> = {
    ollama: 'Ollama',
    openai: 'OpenAI',
    openai_compatible: 'OpenAI-compatible service',
}

type User = ReturnType<typeof userEvent.setup>

/** Continue from the connect step, then from the model step. */
async function finish(user: User) {
    await user.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('heading', { name: 'Pick a model' })
    await user.click(screen.getByRole('button', { name: 'Continue' }))
}

const reviewed = () => screen.findByRole('button', { name: 'Show the exact change' })

/** Choose → connect (key typed when it needs one) → pick a model → the review. */
async function choose(id: string, typeKey = id === 'openai') {
    const user = userEvent.setup()
    await user.click(await screen.findByText(NAMES[id]!, { selector: '.saya-provider-name' }))
    if (typeKey) await user.type(key(), FAKE_KEY)
    await finish(user)
    return user
}

const key = () => screen.getByLabelText('API key') as HTMLInputElement

describe('the review of the engine plan', () => {
    it('shows each config key as a row with before and after, and the file', async () => {
        mount()
        const user = await choose('openai')
        expect(await screen.findByRole('list', { name: 'Also changes' })).toHaveTextContent(
            'Custom address https://old.example/v1 is removed.'
        )
        await user.click(await reviewed())
        const table = await screen.findByRole('table', { name: /Changes to .*config\.toml/ })
        const rows = within(table).getAllByRole('row').slice(1)
        expect(rows.map(r => r.textContent)).toEqual([
            'Provideropenaianthropic',
            'Modeloldclaude-x',
            'Addresshttps://old.example/v1removed',
            'KeyKept in Keychain as “anthropic”',
        ])
        expect(screen.getByText('/home/u/.config/saya/config.toml')).toBeInTheDocument()
        expect(screen.getByText('Will change this file')).toBeInTheDocument()
    })

    it('says the file will be created when it does not exist yet', async () => {
        mount(api({ plan: vi.fn(async () => ({ ...PLAN, created: true })) }))
        const user = await choose('openai')
        await user.click(await reviewed())
        expect(await screen.findByText('Will create this file')).toBeInTheDocument()
    })
})

describe('key and endpoint rules per provider', () => {
    it('plans a local model with no key name and needs no key to save', async () => {
        const { api: a, keys, props } = mount()
        const user = await choose('ollama')
        await reviewed()
        expect(a.plan).toHaveBeenCalledWith({ provider: 'ollama', model: 'llama3' })
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(props.onSaved).toHaveBeenCalled())
        expect(keys.store).not.toHaveBeenCalled()
        expect(a.apply).toHaveBeenCalledWith('plan-1')
    })

    it('needs the gateway address, and plans without a key unless one is asked for', async () => {
        const { api: a, keys, props } = mount()
        const user = userEvent.setup()
        await user.click(
            await screen.findByText(NAMES.openai_compatible!, { selector: '.saya-provider-name' })
        )
        expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
        await user.type(screen.getByLabelText('Base URL'), 'https://gw.example/v1')
        await finish(user)
        await reviewed()
        expect(a.plan).toHaveBeenLastCalledWith({
            provider: 'openai_compatible',
            model: 'm',
            baseUrl: 'https://gw.example/v1',
        })
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(props.onSaved).toHaveBeenCalled())
        expect(keys.store).not.toHaveBeenCalled()
    })

    it('stores a key for the gateway when asked, under its own name, before planning', async () => {
        const { api: a, keys } = mount()
        const user = userEvent.setup()
        await user.click(
            await screen.findByText(NAMES.openai_compatible!, { selector: '.saya-provider-name' })
        )
        await user.type(screen.getByLabelText('Base URL'), 'https://gw.example/v1')
        await user.click(screen.getByLabelText('This address needs an API key'))
        await user.type(key(), FAKE_KEY)
        await finish(user)
        await reviewed()
        expect(keys.store).toHaveBeenCalledWith('openai_compatible', FAKE_KEY)
        expect(a.plan).toHaveBeenLastCalledWith(
            expect.objectContaining({ keyName: 'openai_compatible' })
        )
    })

    it('says that a ticked key is missing, and lets go when the tick is cleared', async () => {
        const { props } = mount()
        const user = userEvent.setup()
        await user.click(
            await screen.findByText(NAMES.openai_compatible!, { selector: '.saya-provider-name' })
        )
        await user.type(screen.getByLabelText('Base URL'), 'https://gw.example/v1')
        await user.type(screen.getByLabelText('Name'), 'My machine')
        const tick = screen.getByLabelText('This address needs an API key')
        await user.click(tick)
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('The key is missing.')
        expect(key()).toHaveFocus()
        expect(screen.queryByRole('heading', { name: 'Pick a model' })).toBeNull()
        await user.click(tick)
        expect(screen.queryByRole('alert')).toBeNull()
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        expect(await screen.findByText('The models My machine offers.')).toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: 'Continue' }))
        await reviewed()
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() =>
            expect(props.onSaved).toHaveBeenCalledWith(
                expect.objectContaining({ label: 'My machine', baseUrl: 'https://gw.example/v1' })
            )
        )
    })

    it('never puts the key into the name, address or model it plans with', async () => {
        const { api: a } = mount()
        const user = await choose('openai')
        await reviewed()
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(a.apply).toHaveBeenCalled())
        expect(JSON.stringify(vi.mocked(a.plan).mock.calls)).not.toContain(FAKE_KEY)
    })
})

describe('engine errors while saving', () => {
    async function save(a: SetupApi) {
        const view = mount(a)
        const user = await choose('openai')
        await reviewed()
        await user.click(screen.getByRole('button', { name: 'Save' }))
        return view
    }

    it('plans again by itself once when the file changed, then saves', async () => {
        const apply = vi
            .fn()
            .mockRejectedValueOnce(rpc(-32003, 'the config file changed'))
            .mockResolvedValue({ written: ['x'] })
        const plan = vi
            .fn()
            .mockResolvedValueOnce(PLAN)
            .mockResolvedValue({ ...PLAN, planId: 'plan-2' })
        const { props, keys } = await save(api({ apply, plan }))
        await waitFor(() => expect(props.onSaved).toHaveBeenCalled())
        expect(apply.mock.calls).toEqual([['plan-1'], ['plan-2']])
        expect(keys.store).toHaveBeenCalledTimes(1)
    })

    it('asks for a new review when the file changed again', async () => {
        const apply = vi.fn().mockRejectedValue(rpc(-32003, 'the config file changed'))
        const { props } = await save(api({ apply }))
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'The config file changed; review again'
        )
        expect(apply).toHaveBeenCalledTimes(2)
        expect(props.onSaved).not.toHaveBeenCalled()
    })

    it('plans again when the plan is unknown or already used', async () => {
        const apply = vi
            .fn()
            .mockRejectedValueOnce(rpc(-32002, 'unknown plan'))
            .mockResolvedValue({ written: ['x'] })
        const plan = vi
            .fn()
            .mockResolvedValueOnce(PLAN)
            .mockResolvedValue({ ...PLAN, planId: 'plan-2' })
        const { props } = await save(api({ apply, plan }))
        await waitFor(() => expect(props.onSaved).toHaveBeenCalled())
        expect(apply).toHaveBeenLastCalledWith('plan-2')
    })

    it('shows the engine message for a refused input, without its method or code', async () => {
        const apply = vi.fn().mockRejectedValue(rpc(-32602, 'model must be one line'))
        await save(api({ apply }))
        expect(await screen.findByRole('alert')).toHaveTextContent(/^model must be one line$/)
    })

    it('shows a refused plan the same way', async () => {
        mount(
            api({ plan: vi.fn().mockRejectedValue(rpc(-32602, 'baseUrl must be http or https')) })
        )
        await choose('openai')
        expect(await screen.findByRole('alert')).toHaveTextContent(
            /^baseUrl must be http or https$/
        )
    })
})

describe('the connection test', () => {
    it('says a check is already running instead of the raw error', async () => {
        mount(api({ probe: vi.fn().mockRejectedValue(rpc(-32001, 'probe running')) }), 'test')
        expect(await screen.findByRole('alert')).toHaveTextContent(
            'A check is already running. Wait a moment, then try again.'
        )
    })
})
