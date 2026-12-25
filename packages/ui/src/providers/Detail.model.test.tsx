import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { MODELS, v1Api, v2Api } from '../../test/providers-fakes'
import { mountDetail } from '../../test/providers-mount'
import { modelField } from '../../test/model-field'

describe('Detail: models', () => {
    it('lists the live models with their facts', async () => {
        mountDetail({ id: 'groq' })
        const list = within(await screen.findByRole('list', { name: 'Models' }))
        expect(list.getByText('gpt-x')).toBeInTheDocument()
        // One quiet line each, with only what is known.
        expect(
            list.getByText('128k context, reads images, $1.5 in / $6 out per million tokens')
        ).toBeInTheDocument()
        expect(list.getByText('8k context')).toBeInTheDocument()
    })

    it('names the key it asks with, never the key, and leaves it out when there is none', async () => {
        const stored = mountDetail({ id: 'groq' })
        await screen.findByRole('list', { name: 'Models' })
        expect(stored.api.models).toHaveBeenCalledWith({ provider: 'groq', keyName: 'groq' })
        const none = mountDetail({ id: 'mistral' })
        await waitFor(() => expect(none.api.models).toHaveBeenCalledWith({ provider: 'mistral' }))
    })

    it('does not ask a typed address for its list, with a saved key, until the field is left', async () => {
        const { api } = mountDetail({ id: 'groq' })
        await userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))
        await userEvent.type(screen.getByLabelText('Base URL'), 'https://gw.example/v1')
        // Longer than the pause the list waits for.
        await new Promise(done => setTimeout(done, 700))
        const asked = () => vi.mocked(api.models!).mock.calls.map(([request]) => request.baseUrl)
        expect(asked().filter(Boolean)).toEqual([])
        await userEvent.tab()
        await waitFor(() => expect(asked()).toContain('https://gw.example/v1'))
        expect(asked().filter(Boolean)).toEqual(['https://gw.example/v1'])
    })

    it('picks a model from the list into the model field', async () => {
        mountDetail({ id: 'groq' })
        await userEvent.click(await screen.findByRole('button', { name: /gpt-y/ }))
        expect(await modelField()).toHaveValue('gpt-y')
    })

    it('still takes a model id typed by hand', async () => {
        mountDetail({ id: 'groq' })
        await screen.findByRole('list', { name: 'Models' })
        const field = await modelField()
        await userEvent.clear(field)
        await userEvent.type(field, 'my-own-model')
        expect(field).toHaveValue('my-own-model')
    })

    it('starts from the active model when this is the active provider', async () => {
        mountDetail({ id: 'openai', activeModel: 'gpt-y' })
        expect(await modelField()).toHaveValue('gpt-y')
    })

    it('searches the list', async () => {
        mountDetail({ id: 'groq' })
        await screen.findByRole('list', { name: 'Models' })
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search models' }), 'gpt-y')
        expect(screen.queryByRole('button', { name: /gpt-x/ })).toBeNull()
        expect(screen.getByRole('button', { name: /gpt-y/ })).toBeInTheDocument()
    })

    it('says the list was fetched just now, and Refresh asks the provider again', async () => {
        const { api } = mountDetail({ id: 'groq' })
        expect(await screen.findByText('Fetched just now')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
        await waitFor(() =>
            expect(api.models).toHaveBeenLastCalledWith({
                provider: 'groq',
                keyName: 'groq',
                refresh: true,
            })
        )
    })

    it('says when the list is the built-in one, and why', async () => {
        mountDetail({
            id: 'groq',
            api: v2Api({
                models: vi.fn(async () => ({
                    ...MODELS,
                    live: false,
                    fetchedAt: undefined,
                    message: 'could not reach the host',
                })),
            }),
        })
        expect(await screen.findByText('From the built-in list')).toBeInTheDocument()
        expect(screen.getByText('could not reach the host')).toBeInTheDocument()
    })

    it('falls back to typing when the list cannot be loaded', async () => {
        mountDetail({
            id: 'groq',
            api: v2Api({
                models: vi.fn(async () => {
                    throw new Error('x')
                }),
            }),
        })
        expect(await screen.findByText(/model list is not available/i)).toBeInTheDocument()
        expect(await modelField()).toHaveValue('g-1')
    })

    it('on a v1 engine: suggestions from the preset, no list, no check', async () => {
        mountDetail({ id: 'groq', api: v1Api() })
        expect(await modelField()).toHaveValue('g-1')
        expect(screen.queryByRole('list', { name: 'Models' })).toBeNull()
        expect(screen.queryByRole('button', { name: 'Test' })).toBeNull()
    })
})

describe('Detail: address', () => {
    it('hides the address behind a disclosure and shows the default as the placeholder', async () => {
        mountDetail({ id: 'openai' })
        expect(screen.queryByLabelText('Base URL')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))
        expect(screen.getByLabelText('Base URL')).toHaveAttribute(
            'placeholder',
            'https://api.openai.example/v1'
        )
    })

    it('asks for the address of a custom endpoint at once, and refuses credentials in it', async () => {
        const { onUse } = mountDetail({ id: 'openai_compatible' })
        const use = screen.getByRole('button', { name: 'Use this provider' })
        await userEvent.type(await modelField(), 'm-1')
        expect(use).toBeDisabled()
        await userEvent.type(screen.getByLabelText('Base URL'), 'https://u:pw@host.example/v1')
        expect(use).toBeDisabled()
        expect(screen.getByText(/without a user name or password/)).toBeInTheDocument()
        await userEvent.clear(screen.getByLabelText('Base URL'))
        await userEvent.type(screen.getByLabelText('Base URL'), 'https://host.example/v1')
        expect(use).toBeEnabled()
        expect(onUse).not.toHaveBeenCalled()
    })

    it('opens with a detected runtime filled in', async () => {
        mountDetail({
            id: 'ollama',
            prefill: { baseUrl: 'http://localhost:1234', model: 'm1' },
        })
        expect(screen.getByLabelText('Base URL')).toHaveValue('http://localhost:1234')
        expect(await modelField()).toHaveValue('m1')
    })
})
