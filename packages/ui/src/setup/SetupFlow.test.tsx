import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { SetupFlow, type SetupFlowProps } from './SetupFlow'
import type { SetupApi } from './types'
import { modelField } from '../../test/model-field'

const FAKE_KEY = 'fake-test-key-0000-not-real'

const PROVIDERS = [
    {
        id: 'alpha',
        name: 'Alpha AI',
        needsBaseUrl: false,
        defaultModel: 'a-1',
        models: ['a-1', 'a-2'],
    },
    { id: 'custom', name: 'Custom endpoint', needsBaseUrl: true },
]

function api(over: Partial<SetupApi> = {}): SetupApi {
    return {
        status: vi.fn(async () => ({
            configured: false,
            keySource: 'none' as const,
            problems: [],
        })),
        providers: vi.fn(async () => PROVIDERS),
        plan: vi.fn(async () => ({
            planId: 'plan-1',
            file: '/home/u/.config/saya/config.toml',
            created: false,
            changes: [{ path: 'ai.model', before: 'old', after: 'a-1' }],
        })),
        apply: vi.fn(async () => ({ written: ['/home/u/.config/saya/config.toml'] })),
        probe: vi.fn(async () => ({ ok: true, message: 'Reached the provider.' })),
        ...over,
    }
}

function mount(over: Partial<SetupFlowProps> = {}, a: SetupApi = api()) {
    const keys = { store: vi.fn(async () => undefined), remove: vi.fn(async () => undefined) }
    const props = { onSaved: vi.fn(), onDone: vi.fn(), onSkip: vi.fn(), onChange: vi.fn() }
    const view = render(<SetupFlow api={a} keys={keys} {...props} {...over} />)
    return { ...view, api: a, keys, props }
}

const keyField = () => screen.getByLabelText('API key') as HTMLInputElement
const row = (name: string) => screen.getByText(name, { selector: '.saya-provider-name' })

const next = (user: ReturnType<typeof userEvent.setup>, name = 'Continue') =>
    user.click(screen.getByRole('button', { name }))

/** Choose Alpha AI → key typed → Continue → the model step → Continue → the review. */
async function toReview(typeKey = true, user = userEvent.setup()) {
    await screen.findByLabelText('Search providers')
    await user.click(row('Alpha AI'))
    if (typeKey) await user.type(await screen.findByLabelText('API key'), FAKE_KEY)
    await next(user)
    await modelField()
    await next(user)
    await screen.findByRole('button', { name: 'Show the exact change' })
    return user
}

describe('SetupFlow: gallery and provider page', () => {
    it('lists the engine presets and offers the model for the chosen provider', async () => {
        mount()
        await screen.findByLabelText('Search providers')
        expect(row('Alpha AI')).toBeInTheDocument()
        await userEvent.click(row('Alpha AI'))
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
        expect(await modelField()).toHaveValue('a-1')
    })

    it('goes back to the list from the connect step', async () => {
        mount()
        await userEvent.click(
            await screen.findByText('Custom endpoint', { selector: '.saya-provider-name' })
        )
        await userEvent.click(screen.getByRole('button', { name: 'Back' }))
        expect(screen.getByLabelText('Search providers')).toBeInTheDocument()
    })

    it('shows the problems the engine found and the skip link', async () => {
        const { props } = mount({ problems: ['no provider is configured'] })
        expect(await screen.findByText('No provider is configured')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Skip for now' }))
        expect(props.onSkip).toHaveBeenCalled()
    })
})

describe('SetupFlow: key and review', () => {
    it('plans the change for the chosen provider and shows it as a diff', async () => {
        const { api: a } = mount()
        const user = await toReview()
        expect(a.plan).toHaveBeenCalledWith({ provider: 'alpha', model: 'a-1', keyName: 'alpha' })
        expect(screen.getByText('New chats will use a-1 from Alpha AI.')).toBeInTheDocument()
        expect(screen.queryByRole('table')).toBeNull()
        await user.click(screen.getByRole('button', { name: 'Show the exact change' }))
        expect(await screen.findByLabelText(/Changes to .*config\.toml/)).toBeInTheDocument()
    })

    it('takes the key in a password field and never echoes it back', async () => {
        mount()
        const user = userEvent.setup()
        await user.click(await screen.findByText('Alpha AI', { selector: '.saya-provider-name' }))
        expect(keyField()).toHaveAttribute('type', 'password')
        await user.type(keyField(), FAKE_KEY)
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })

    it('stores the key, then applies the plan, then reports saved, with the field cleared', async () => {
        const { keys, api: a, props } = mount()
        const order: string[] = []
        keys.store.mockImplementation(async () => void order.push('store'))
        vi.mocked(a.apply).mockImplementation(async () => {
            order.push('apply')
            return { written: ['x'] }
        })
        const user = await toReview()
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(props.onSaved).toHaveBeenCalled())
        expect(keys.store).toHaveBeenCalledWith('alpha', FAKE_KEY)
        expect(a.apply).toHaveBeenCalledWith('plan-1')
        expect(order).toEqual(['store', 'apply'])
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })

    it('says a store failure in fixed words, never plans or applies, and never shows the key', async () => {
        const { keys, api: a } = mount()
        keys.store.mockRejectedValue(new Error(`failed for ${FAKE_KEY}`))
        const user = userEvent.setup()
        await user.click(await screen.findByText('Alpha AI', { selector: '.saya-provider-name' }))
        await user.type(keyField(), FAKE_KEY)
        await next(user)
        expect(await screen.findByRole('alert')).toHaveTextContent(/could not be stored/i)
        expect(screen.queryByRole('button', { name: 'Show the exact change' })).toBeNull()
        expect(screen.queryByLabelText('Model')).toBeNull()
        expect(document.body.textContent).not.toContain(FAKE_KEY)
        expect(a.plan).not.toHaveBeenCalled()
        expect(a.apply).not.toHaveBeenCalled()
    })

    it('after applying fails, Save tries again without asking for the key again', async () => {
        const { keys, api: a, props } = mount()
        vi.mocked(a.apply).mockRejectedValueOnce(new Error('the file changed'))
        const user = await toReview()
        await user.click(screen.getByRole('button', { name: 'Save' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('the file changed')
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(props.onSaved).toHaveBeenCalled())
        expect(keys.store).toHaveBeenCalledTimes(1)
    })

    it('needs a key before the provider can be used', async () => {
        const { keys } = mount()
        const user = userEvent.setup()
        await user.click(await screen.findByText('Alpha AI', { selector: '.saya-provider-name' }))
        expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
        expect(keys.store).not.toHaveBeenCalled()
    })

    it('Back from the review returns to the model step', async () => {
        mount()
        const user = await toReview()
        await user.click(screen.getByRole('button', { name: 'Back' }))
        expect(await modelField()).toBeInTheDocument()
    })
})

describe('SetupFlow: test connection', () => {
    it('probes and offers to finish when it works', async () => {
        const { props } = mount({ startAt: 'test' })
        expect(await screen.findByText('The provider answered.')).toBeInTheDocument()
        expect(screen.getByRole('heading', { name: 'SAYA is ready' })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Start a chat' }))
        expect(props.onDone).toHaveBeenCalled()
    })

    it('says why it failed and lets the user change the settings or try again', async () => {
        const probe = vi
            .fn()
            .mockResolvedValueOnce({ ok: false, message: 'The provider refused the key.' })
            .mockResolvedValueOnce({ ok: true, message: 'ok now' })
        const { props } = mount({ startAt: 'test' }, api({ probe }))
        expect(await screen.findByText('The provider refused the key.')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
        expect(await screen.findByText('The provider answered.')).toBeInTheDocument()
        expect(probe).toHaveBeenCalledTimes(2)
        expect(props.onChange).not.toHaveBeenCalled()
    })

    it('goes back to the settings from a failed test', async () => {
        const probe = vi.fn().mockResolvedValue({ ok: false, message: 'no' })
        const { props } = mount({ startAt: 'test' }, api({ probe }))
        await screen.findByText('no')
        await userEvent.click(screen.getByRole('button', { name: 'Back' }))
        expect(props.onChange).toHaveBeenCalled()
    })
})
