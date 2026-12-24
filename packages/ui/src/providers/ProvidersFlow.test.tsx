import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeKeys, v1Api, v2Api } from '../../test/providers-fakes'
import type { SetupApi } from '../setup/types'
import { ProvidersFlow } from './ProvidersFlow'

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

describe('ProvidersFlow (v2 engine)', () => {
    it('shows every group with its badges, then a provider page, then the review, then saves', async () => {
        const api = v2Api()
        const { onSaved } = mount(api)
        expect(await screen.findByRole('region', { name: 'Popular' })).toBeInTheDocument()
        expect(screen.getByText('Active')).toBeInTheDocument()
        await userEvent.click(await row('Groq'))
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(onSaved).toHaveBeenCalled())
        expect(api.plan).toHaveBeenCalledWith({ provider: 'groq', model: 'g-1', keyName: 'groq' })
        expect(api.apply).toHaveBeenCalledWith('plan-1')
    })

    it('starts the Active provider from the model the engine uses now', async () => {
        mount(v2Api())
        await userEvent.click(await row('OpenAI'))
        expect(screen.getByLabelText('Model')).toHaveValue('gpt-x')
    })

    it('checks a candidate before anything is saved', async () => {
        const api = v2Api()
        mount(api)
        await userEvent.click(await row('Groq'))
        await userEvent.click(screen.getByRole('button', { name: 'Check' }))
        expect(await screen.findByText('It works.')).toBeInTheDocument()
        expect(api.apply).not.toHaveBeenCalled()
    })

    it('opens Ollama with a detected runtime filled in', async () => {
        mount(v2Api(), true)
        await userEvent.click(
            await screen.findByRole('button', { name: /Ollama.*localhost:11434/ })
        )
        expect(screen.getByLabelText('Base URL')).toHaveValue('http://localhost:11434')
        expect(screen.getByLabelText('Model')).toHaveValue('llama3')
    })

    it('opens any other runtime as a compatible endpoint with its address', async () => {
        mount(v2Api(), true)
        await userEvent.click(await screen.findByRole('button', { name: /LM Studio/ }))
        expect(
            screen.getByRole('heading', { name: 'OpenAI-compatible endpoint' })
        ).toBeInTheDocument()
        expect(screen.getByLabelText('Base URL')).toHaveValue('http://localhost:1234')
        expect(screen.getByLabelText('Model')).toHaveValue('m1')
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
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(onSaved).toHaveBeenCalled())
        expect(api.plan).toHaveBeenCalledWith({
            provider: 'azure',
            model: 'my-deployment',
            cloud: { baseUrl: 'https://r.openai.azure.com', auth: 'entra' },
        })
        expect(api.apply).toHaveBeenCalledWith('plan-1')
    })

    it('Back from the review keeps what was typed, a cloud route included', async () => {
        mount(v2Api())
        await userEvent.click(await row('Azure OpenAI'))
        await userEvent.type(screen.getByLabelText('Endpoint'), 'https://r.openai.azure.com')
        await userEvent.clear(screen.getByLabelText('Model'))
        await userEvent.type(screen.getByLabelText('Model'), 'dep-2')
        await userEvent.type(
            screen.getByLabelText('Authentication (key, entra, aws or adc)'),
            'entra'
        )
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Back' }))
        expect(screen.getByLabelText('Endpoint')).toHaveValue('https://r.openai.azure.com')
        expect(screen.getByLabelText('Model')).toHaveValue('dep-2')
    })

    it('Back from the review returns to the same page', async () => {
        mount(v2Api())
        await userEvent.click(await row('Groq'))
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Back' }))
        expect(screen.getByLabelText('Model')).toHaveValue('g-1')
    })

    it('shows a provider list that could not load as a message', async () => {
        mount(v2Api({ providers: vi.fn().mockRejectedValue(new Error('x')) }))
        expect(await screen.findByRole('alert')).toBeInTheDocument()
    })
})

describe('ProvidersFlow (v1 engine)', () => {
    it('keeps the r5 flow: no local section, no check, no list', async () => {
        const api = v1Api()
        mount(api, true)
        await userEvent.click(await row('Groq'))
        expect(screen.queryByRole('region', { name: 'Local' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Check' })).toBeNull()
        expect(screen.queryByRole('list', { name: 'Models' })).toBeNull()
        await userEvent.type(screen.getByLabelText('API key'), 'fake-test-key-0000-not-real')
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(api.apply).toHaveBeenCalled())
    })

    it('badges only the active provider', async () => {
        mount(v1Api())
        await row('OpenAI')
        expect(screen.getAllByText('Active')).toHaveLength(1)
        expect(screen.queryByText('Not set')).toBeNull()
    })
})
