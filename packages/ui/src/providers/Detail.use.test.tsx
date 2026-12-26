import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FAKE_KEY, v2Api } from '../../test/providers-fakes'
import { mountDetail } from '../../test/providers-mount'
import { modelField } from '../../test/model-field'

const check = () => screen.getByRole('button', { name: 'Test' })

describe('Detail: check before saving', () => {
    it('checks the candidate with its key name and shows the result', async () => {
        const { api } = mountDetail({ id: 'groq' })
        await userEvent.click(check())
        expect(await screen.findByText('Groq answered.')).toBeInTheDocument()
        expect(api.check).toHaveBeenCalledWith({ provider: 'groq', model: 'g-1', keyName: 'groq' })
        expect(api.plan).not.toHaveBeenCalled()
        expect(api.apply).not.toHaveBeenCalled()
    })

    it.each([
        ['auth', 'The key was not accepted.'],
        ['model', 'Groq has no model by that name.'],
        ['network', 'SAYA could not reach Groq.'],
        ['rate_limit', 'Too many requests.'],
        ['endpoint', 'Groq did not find this model, or not at this address.'],
        ['other', 'Groq could not answer.'],
    ] as const)('classifies %s and says what to do next', async (code, title) => {
        mountDetail({
            id: 'groq',
            api: v2Api({ check: vi.fn(async () => ({ ok: false, code, message: 'detail line' })) }),
        })
        await userEvent.click(check())
        expect(await screen.findByText(title)).toBeInTheDocument()
        // The provider's own words only where the failure has no name of its own.
        expect(screen.queryByText('detail line') !== null).toBe(code === 'other')
    })

    it('stores a typed key first, then checks with its name', async () => {
        const { api, keys } = mountDetail({ id: 'mistral' })
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(check())
        await screen.findByText('Mistral answered.')
        expect(keys.store).toHaveBeenCalledWith('mistral', FAKE_KEY)
        expect(api.check).toHaveBeenCalledWith(expect.objectContaining({ keyName: 'mistral' }))
        expect(keys.store.mock.invocationCallOrder[0]!).toBeLessThan(
            vi.mocked(api.check!).mock.invocationCallOrder[0]!
        )
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })

    it('shows a refused request as a message', async () => {
        mountDetail({
            id: 'groq',
            api: v2Api({
                check: vi.fn(async () => {
                    throw { code: -32001, message: 'busy' }
                }),
            }),
        })
        await userEvent.click(check())
        expect(await screen.findByRole('alert')).toBeInTheDocument()
    })
})

describe('Detail: use this provider', () => {
    it('hands over the choice: model, key name and address', async () => {
        const { onUse } = mountDetail({ id: 'groq' })
        await userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))
        await userEvent.type(screen.getByLabelText('Base URL'), 'https://gw.example/v1')
        const use = screen.getByRole('button', { name: 'Use this provider' })
        // Leaving the field asks for the new address's list, which has to arrive first.
        await userEvent.tab()
        await waitFor(() => expect(use).toBeEnabled())
        await userEvent.click(use)
        await waitFor(() => expect(onUse).toHaveBeenCalled())
        expect(onUse.mock.calls[0]![0]).toMatchObject({
            provider: { id: 'groq' },
            model: 'g-1',
            keyName: 'groq',
            baseUrl: 'https://gw.example/v1',
        })
    })

    it('does not name a key for a key from the environment', async () => {
        const { onUse } = mountDetail({ id: 'anthropic' })
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await waitFor(() => expect(onUse).toHaveBeenCalled())
        expect(onUse.mock.calls[0]![0].keyName).toBeUndefined()
    })

    it('waits for a key when the provider needs one and none is set', async () => {
        const { onUse, keys } = mountDetail({ id: 'mistral' })
        const use = screen.getByRole('button', { name: 'Use this provider' })
        expect(use).toBeDisabled()
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        expect(use).toBeEnabled()
        await userEvent.click(use)
        await waitFor(() => expect(onUse).toHaveBeenCalled())
        expect(keys.store).toHaveBeenCalledWith('mistral', FAKE_KEY)
        expect(onUse.mock.calls[0]![0].keyName).toBe('mistral')
    })

    it('needs no key for a local runtime', async () => {
        const { onUse } = mountDetail({ id: 'ollama' })
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await waitFor(() => expect(onUse).toHaveBeenCalled())
        expect(onUse.mock.calls[0]![0].keyName).toBeUndefined()
    })

    it('needs a model', async () => {
        mountDetail({ id: 'groq' })
        await userEvent.clear(await modelField())
        expect(screen.getByRole('button', { name: 'Use this provider' })).toBeDisabled()
        expect(check()).toBeDisabled()
    })

    it('keeps the name given to a custom endpoint in the app, beside the choice', async () => {
        const { onUse } = mountDetail({ id: 'openai_compatible' })
        await userEvent.type(screen.getByLabelText('Name'), 'Team gateway')
        await userEvent.type(await modelField(), 'm-1')
        await userEvent.type(screen.getByLabelText('Base URL'), 'https://gw.example/v1')
        const use = screen.getByRole('button', { name: 'Use this provider' })
        // Leaving the field asks for the new address's list, which has to arrive first.
        await userEvent.tab()
        await waitFor(() => expect(use).toBeEnabled())
        await userEvent.click(use)
        await waitFor(() => expect(onUse).toHaveBeenCalled())
        expect(onUse.mock.calls[0]![0]).toMatchObject({ label: 'Team gateway', model: 'm-1' })
    })

    it('goes back to the list', async () => {
        const { onBack } = mountDetail({ id: 'groq' })
        await userEvent.click(screen.getByRole('button', { name: 'Back to Providers' }))
        expect(onBack).toHaveBeenCalled()
    })
})
