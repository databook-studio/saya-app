import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FAKE_KEY, v2Api } from '../../test/providers-fakes'
import { mountDetail } from '../../test/providers-mount'
import { modelField } from '../../test/model-field'

const field = (label: string) => screen.getByLabelText(label)
const advanced = () => userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))
const check = () => screen.getByRole('button', { name: 'Test' })
const use = () => screen.getByRole('button', { name: 'Use this provider' })

describe('Detail: a cloud route', () => {
    it("draws the route's own questions with required marks and placeholders", async () => {
        mountDetail({ id: 'azure' })
        expect(screen.queryByLabelText('API version')).toBeNull()
        await advanced()
        expect(field('Endpoint')).toBeRequired()
        expect(field('Endpoint')).toHaveAttribute(
            'placeholder',
            'https://<resource>.openai.azure.com'
        )
        expect(field('API version')).not.toBeRequired()
        expect(field('API version')).toHaveAttribute('placeholder', '2024-10-21')
        expect(screen.getByText('Endpoint').closest('label')).toHaveAttribute('data-required')
        expect(screen.getByText('API version').closest('label')).not.toHaveAttribute(
            'data-required'
        )
        // The base-address box of the other providers is not drawn: the route asks for its own.
        expect(screen.queryByLabelText('Base URL')).toBeNull()
        expect(screen.queryByText(/terminal/i)).toBeNull()
    })

    it('waits for every required answer before it checks or continues', async () => {
        mountDetail({ id: 'bedrock' })
        expect(check()).toBeDisabled()
        expect(use()).toBeDisabled()
        await userEvent.type(field('AWS region'), 'eu-west-1')
        expect(check()).toBeEnabled()
        expect(use()).toBeEnabled()
    })

    it('refuses an endpoint that is not an http or https address', async () => {
        mountDetail({ id: 'azure' })
        await userEvent.type(field('Endpoint'), 'not a url')
        expect(screen.getByText(/http or https address/)).toBeInTheDocument()
        expect(use()).toBeDisabled()
    })

    it('needs a key only when the sign-in mode is a key', async () => {
        mountDetail({ id: 'azure' })
        // Azure signs in with a key unless told otherwise.
        expect(screen.getByLabelText('API key')).toBeInTheDocument()
        await userEvent.type(field('Endpoint'), 'https://r.openai.azure.com')
        expect(use()).toBeDisabled()
        await userEvent.type(field('Authentication (key, entra, aws or adc)'), 'entra')
        expect(screen.queryByLabelText('API key')).toBeNull()
        expect(use()).toBeEnabled()
    })

    it('needs no key for a route that signs in another way, and offers one when asked for', async () => {
        mountDetail({ id: 'bedrock' })
        expect(screen.queryByLabelText('API key')).toBeNull()
        await userEvent.type(field('AWS region'), 'eu-west-1')
        await userEvent.type(field('Authentication (key, entra, aws or adc)'), 'key')
        expect(screen.getByLabelText('API key')).toBeInTheDocument()
        expect(use()).toBeDisabled()
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        expect(use()).toBeEnabled()
    })

    it('checks the route with its answers, leaving blanks out', async () => {
        const { api } = mountDetail({ id: 'azure' })
        await userEvent.type(field('Endpoint'), ' https://r.openai.azure.com ')
        await userEvent.type(field('Authentication (key, entra, aws or adc)'), 'entra')
        await userEvent.click(check())
        expect(await screen.findByText('Azure OpenAI answered.')).toBeInTheDocument()
        expect(api.check).toHaveBeenCalledWith({
            provider: 'azure',
            model: 'my-deployment',
            cloud: { baseUrl: 'https://r.openai.azure.com', auth: 'entra' },
        })
    })

    it('stores a typed key, then names it with the route', async () => {
        const { api, keys } = mountDetail({ id: 'azure' })
        await userEvent.type(field('Endpoint'), 'https://r.openai.azure.com')
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(check())
        await screen.findByText('Azure OpenAI answered.')
        expect(keys.store).toHaveBeenCalledWith('azure', FAKE_KEY)
        expect(api.check).toHaveBeenCalledWith({
            provider: 'azure',
            model: 'my-deployment',
            keyName: 'azure',
            cloud: { baseUrl: 'https://r.openai.azure.com' },
        })
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })

    it('hands the route to the review as the whole answer', async () => {
        const { onUse } = mountDetail({ id: 'bedrock' })
        await userEvent.type(field('AWS region'), 'eu-west-1')
        await advanced()
        await userEvent.type(field('Shared-credentials profile'), 'work')
        await userEvent.click(use())
        await waitFor(() => expect(onUse).toHaveBeenCalled())
        expect(onUse).toHaveBeenCalledWith(
            expect.objectContaining({
                model: 'bedrock-model',
                cloud: { region: 'eu-west-1', profile: 'work' },
            })
        )
        expect(onUse.mock.calls[0]?.[0]).not.toHaveProperty('baseUrl')
    })

    it('asks no provider for a live list', async () => {
        const { api } = mountDetail({ id: 'azure', api: v2Api() })
        await modelField()
        expect(vi.mocked(api.models!)).not.toHaveBeenCalled()
    })
})
