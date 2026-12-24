import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { INFO, phaseApi } from '../../test/models-fakes'
import type { SetupApi } from '../setup/types'
import { ModelsSection } from './ModelsSection'

const status = (over: object = {}) =>
    vi.fn(async () => ({
        configured: true,
        provider: 'openai',
        model: 'gpt-x',
        endpointHost: 'api.openai.example',
        keySource: 'keyring' as const,
        keyName: 'openai',
        problems: [],
        ...over,
    }))

function mount(api: SetupApi, chatModel?: string) {
    const restart = vi.fn()
    const onOpenProvider = vi.fn()
    render(
        <ModelsSection
            page={{ api, keys: undefined as never, restart }}
            chatModel={chatModel}
            onOpenProvider={onOpenProvider}
        />
    )
    return { restart, onOpenProvider }
}

const change = async () =>
    userEvent.click(await screen.findByRole('button', { name: 'Change the default model' }))

describe('Settings > Models: the default model', () => {
    it('shows it, and changes it through the review with the key named again', async () => {
        const api = phaseApi({ status: status() })
        const { restart } = mount(api)
        const row = await screen.findByRole('region', { name: 'Default model' })
        expect(within(row).getByText('OpenAI · gpt-x')).toBeInTheDocument()
        await change()
        await userEvent.click(await screen.findByRole('button', { name: /gpt-y/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Review the change' }))
        await waitFor(() =>
            expect(api.plan).toHaveBeenCalledWith({
                provider: 'openai',
                model: 'gpt-y',
                keyName: 'openai',
            })
        )
        expect(api.apply).not.toHaveBeenCalled()
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
    })

    it('will not save a change that would also remove the custom address', async () => {
        const api = phaseApi({
            status: status(),
            plan: vi.fn(async () => ({
                planId: 'plan-1',
                file: '/tmp/config.toml',
                created: false,
                changes: [
                    { path: 'ai.model', before: 'gpt-x', after: 'gpt-y' },
                    { path: 'ai.base_url', before: 'https://gateway.example', after: null },
                ],
            })),
        })
        mount(api)
        await change()
        await userEvent.click(await screen.findByRole('button', { name: /gpt-y/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Review the change' }))
        expect(await screen.findByRole('alert')).toHaveTextContent('also change Endpoint')
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
        expect(api.apply).not.toHaveBeenCalled()
    })

    it('opens the provider page instead where the key reference cannot be written back', async () => {
        const api = phaseApi({ status: status({ keySource: 'file', keyName: undefined }) })
        const { onOpenProvider } = mount(api)
        await change()
        expect(onOpenProvider).toHaveBeenCalledWith('openai')
        expect(api.plan).not.toHaveBeenCalled()
    })

    it('says when the Chats page chose another model for new chats', async () => {
        mount(phaseApi({ status: status() }), 'gpt-y')
        expect(await screen.findByText(/start with gpt-y/)).toBeInTheDocument()
    })

    it('keeps the jobs closed until one is used', async () => {
        mount(phaseApi({ status: status() }, { ...INFO, roles: {} }))
        const jobs = await screen.findByRole('button', {
            name: 'Different models for different jobs',
        })
        expect(jobs).toHaveAttribute('aria-expanded', 'false')
        expect(screen.queryByRole('region', { name: 'Jobs' })).toBeNull()
        await userEvent.click(jobs)
        expect(screen.getByRole('region', { name: 'Jobs' })).toBeInTheDocument()
    })
})
