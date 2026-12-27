import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeKeys, MODELS, v1Api, v2Api } from '../../test/providers-fakes'
import type { SetupApi } from '../setup/types'
import { ProvidersFlow } from './ProvidersFlow'
import { modelField } from '../../test/model-field'

function mount(api: SetupApi, hosts = false) {
    const keys = fakeKeys()
    const set = vi.fn()
    const onSaved = vi.fn()
    render(
        <ProvidersFlow
            api={api}
            keys={keys}
            hosts={hosts ? { list: [], set } : undefined}
            onSaved={onSaved}
        />
    )
    return { keys, set, onSaved }
}

const row = (name: string) => screen.findByText(name, { selector: '.saya-provider-name' })
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const finish = async () => {
    await press('Continue')
    await screen.findByRole('heading', { name: 'Pick a model' })
    await press('Continue')
}
const KEY = 'fake-test-key-0000-not-real'

describe('ProvidersFlow (v2 engine)', () => {
    it('never fills in a model the list does not have, and says so about one typed', async () => {
        const api = v2Api({ models: vi.fn(async () => MODELS) })
        mount(api)
        await userEvent.click(await row('Groq'))
        await press('Continue')
        await screen.findByRole('button', { name: /gpt-x/ })
        expect(screen.getByRole('button', { name: 'Continue' })).toBeDisabled()
        await press('Use a model that is not listed')
        expect(await modelField()).toHaveValue('')
        await userEvent.type(await modelField(), 'my-own')
        expect(screen.getByText(/“my-own” is not in this list/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Continue' })).toBeEnabled()
    })

    it('chooses, connects with a test, picks a model, reviews, then saves', async () => {
        const api = v2Api()
        const { onSaved } = mount(api)
        expect(await screen.findByRole('region', { name: 'Popular' })).toBeInTheDocument()
        expect(screen.getByRole('list', { name: 'Steps' })).toBeInTheDocument()
        await userEvent.click(await row('Groq'))
        expect(screen.getByRole('heading', { name: 'Connect Groq' })).toHaveFocus()
        await press('Continue')
        expect(await screen.findByRole('heading', { name: 'Pick a model' })).toHaveFocus()
        expect(api.check).toHaveBeenCalledWith({ provider: 'groq', model: 'g-1', keyName: 'groq' })
        expect(api.apply).not.toHaveBeenCalled()
        await press('Continue')
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(onSaved).toHaveBeenCalled())
        expect(onSaved.mock.calls[0]![1]).toBe(true)
        expect(api.plan).toHaveBeenCalledWith({ provider: 'groq', model: 'g-1', keyName: 'groq' })
        expect(api.apply).toHaveBeenCalledWith('plan-1')
    })

    it('keeps the key and changes no setting when the model is not for new chats', async () => {
        const api = v2Api()
        const { onSaved } = mount(api)
        await userEvent.click(await row('Groq'))
        await press('Continue')
        await userEvent.click(await screen.findByRole('switch', { name: 'Use for new chats' }))
        await press('Finish')
        await waitFor(() => expect(onSaved).toHaveBeenCalled())
        expect(onSaved.mock.calls[0]![1]).toBe(false)
        expect(api.plan).not.toHaveBeenCalled()
        expect(api.apply).not.toHaveBeenCalled()
    })

    it('stays on the connect step when the key is refused, and can take it back', async () => {
        const api = v2Api({
            check: vi.fn(async () => ({ ok: false, code: 'auth' as const, message: 'refused' })),
        })
        const { keys } = mount(api)
        await userEvent.click(await row('Mistral'))
        await userEvent.type(screen.getByLabelText('API key'), KEY)
        await press('Continue')
        expect(await screen.findByRole('alert')).toHaveTextContent('The key was not accepted.')
        expect(screen.getByRole('heading', { name: 'Connect Mistral' })).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Continue anyway' })).toBeInTheDocument()
        await press('Remove the key you just saved')
        await waitFor(() => expect(keys.remove).toHaveBeenCalledWith('mistral'))
        expect(document.body.textContent).not.toContain(KEY)
    })

    it('says nothing of a test that answers after Back, and saves nothing', async () => {
        let answer: (value: { ok: boolean; code: 'ok'; message: string }) => void = () => undefined
        const api = v2Api({
            check: vi.fn(
                () => new Promise<{ ok: boolean; code: 'ok'; message: string }>(r => (answer = r))
            ),
        })
        mount(api)
        await userEvent.click(await row('Groq'))
        await press('Continue')
        expect(await screen.findByText('Testing the connection…')).toBeInTheDocument()
        await press('Back')
        await act(async () => answer({ ok: true, code: 'ok', message: '' }))
        expect(screen.getByRole('heading', { name: 'Add a provider' })).toBeInTheDocument()
        expect(screen.queryByRole('heading', { name: 'Pick a model' })).toBeNull()
        expect(api.plan).not.toHaveBeenCalled()
    })

    it('starts the Active provider from the model the engine uses now', async () => {
        mount(v2Api())
        await userEvent.click(await row('OpenAI'))
        await press('Continue')
        expect(await modelField()).toHaveValue('gpt-x')
    })

    it('opens Ollama with a detected runtime filled in', async () => {
        mount(v2Api(), true)
        await userEvent.click(
            await screen.findByRole('button', { name: /Ollama.*localhost:11434/ })
        )
        expect(screen.getByLabelText('Base URL')).toHaveValue('http://localhost:11434')
        await press('Continue')
        expect(await modelField()).toHaveValue('llama3')
    })

    it('opens any other runtime as a compatible endpoint with its address', async () => {
        mount(v2Api(), true)
        await userEvent.click(await screen.findByRole('button', { name: /LM Studio/ }))
        expect(
            screen.getByRole('heading', { name: 'Connect OpenAI-compatible service' })
        ).toBeInTheDocument()
        expect(screen.getByLabelText('Base URL')).toHaveValue('http://localhost:1234')
        await press('Continue')
        expect(await modelField()).toHaveValue('m1')
    })

    it('sets up a cloud route: its questions, the review of the whole answer, then the save', async () => {
        const api = v2Api()
        const { onSaved } = mount(api)
        await userEvent.click(await row('Azure OpenAI'))
        await userEvent.type(screen.getByLabelText('Endpoint'), 'https://r.openai.azure.com')
        await userEvent.type(
            screen.getByLabelText('Authentication (key, entra, aws or adc)'),
            'entra'
        )
        await finish()
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(onSaved).toHaveBeenCalled())
        expect(api.plan).toHaveBeenCalledWith({
            provider: 'azure',
            model: 'my-deployment',
            cloud: { baseUrl: 'https://r.openai.azure.com', auth: 'entra' },
        })
        expect(api.apply).toHaveBeenCalledWith('plan-1')
    })

    it('Back from the review and the model step keeps what was typed, a cloud route included', async () => {
        mount(v2Api())
        await userEvent.click(await row('Azure OpenAI'))
        await userEvent.type(screen.getByLabelText('Endpoint'), 'https://r.openai.azure.com')
        await userEvent.type(
            screen.getByLabelText('Authentication (key, entra, aws or adc)'),
            'entra'
        )
        await press('Continue')
        await userEvent.clear(await modelField())
        await userEvent.type(await modelField(), 'dep-2')
        await press('Continue')
        await userEvent.click(await screen.findByRole('button', { name: 'Back' }))
        expect(await modelField()).toHaveValue('dep-2')
        await press('Back')
        expect(screen.getByLabelText('Endpoint')).toHaveValue('https://r.openai.azure.com')
    })

    it('shows a provider list that could not load as a message', async () => {
        mount(v2Api({ providers: vi.fn().mockRejectedValue(new Error('x')) }))
        expect(await screen.findByRole('alert')).toBeInTheDocument()
    })
})

describe('ProvidersFlow (v1 engine)', () => {
    it('keeps the plain flow: no local section, no test, no list', async () => {
        const api = v1Api()
        mount(api, true)
        await userEvent.click(await row('Groq'))
        await userEvent.type(screen.getByLabelText('API key'), KEY)
        await press('Continue')
        expect(await screen.findByRole('heading', { name: 'Pick a model' })).toBeInTheDocument()
        expect(screen.queryByRole('list', { name: 'Models' })).toBeNull()
        expect(screen.queryByRole('switch')).toBeNull()
        await press('Continue')
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(api.apply).toHaveBeenCalled())
    })

    it('marks only the active provider', async () => {
        mount(v1Api())
        await row('OpenAI')
        expect(screen.getAllByText('In use')).toHaveLength(1)
        expect(screen.queryByText('Not set')).toBeNull()
    })
})
