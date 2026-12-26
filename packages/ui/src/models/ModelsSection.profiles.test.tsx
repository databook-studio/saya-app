import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { RpcError } from '@saya/acp-client'
import { phaseApi } from '../../test/models-fakes'
import type { SetupApi } from '../setup/types'
import { ModelsSection, type ModelsPrefill } from './ModelsSection'
import { modelField } from '../../test/model-field'

function mount(api: SetupApi = phaseApi(), prefill?: ModelsPrefill) {
    const restart = vi.fn()
    render(<ModelsSection page={{ api, keys: undefined as never, restart }} prefill={prefill} />)
    return { api, restart }
}

/** Opens a saved model's menu and picks from it. */
async function choose(name: string, item: 'Edit' | 'Remove') {
    await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }))
    await userEvent.click(await screen.findByRole('menuitem', { name: item }))
}

const row = async (name: string) => {
    const list = await screen.findByRole('list', { name: 'Saved models' })
    return within(list).getByText(name).closest('li') as HTMLElement
}

describe('Settings > Models: the profiles', () => {
    it('lists each profile with its model, description, layer and whether it can be used', async () => {
        mount()
        const planner = await row('planner')
        expect(within(planner).getByText(/OpenAI · gpt-x/)).toBeInTheDocument()
        expect(within(planner).getByText('deep planning')).toBeInTheDocument()
        expect(within(planner).queryByText('user')).toBeNull()
        const shared = await row('shared')
        expect(within(shared).getByText('Shared by this project')).toBeInTheDocument()
        expect(within(shared).getByText('No key for mistral')).toBeInTheDocument()
        expect(within(shared).queryByRole('button', { name: /Actions/ })).toBeNull()
        expect(
            within(planner).getByRole('button', { name: 'Actions for planner' })
        ).toBeInTheDocument()
    })

    it('makes a profile from a connected provider, shows the review, then saves and restarts', async () => {
        const { api, restart } = mount()
        await userEvent.click(await screen.findByRole('button', { name: 'Add a saved model' }))
        const provider = await screen.findByLabelText('Provider')
        const offered = within(provider)
            .getAllByRole('option')
            .map(o => o.textContent)
        expect(offered).toEqual([
            'Choose a provider',
            'OpenAI',
            'Anthropic',
            'Ollama',
            'Groq',
            'OpenAI-compatible service',
        ])
        await userEvent.selectOptions(provider, 'openai')
        await userEvent.click(await screen.findByRole('button', { name: /gpt-y/ }))
        await userEvent.type(screen.getByLabelText('Name'), 'writer')
        await userEvent.type(screen.getByLabelText('Description'), 'drafting')
        await userEvent.click(screen.getByRole('button', { name: 'Review the change' }))
        expect(api.models).toHaveBeenCalledWith(expect.objectContaining({ provider: 'openai' }))
        await waitFor(() =>
            expect(api.plan).toHaveBeenCalledWith({
                profiles: {
                    upsert: [
                        {
                            name: 'writer',
                            provider: 'openai',
                            model: 'gpt-y',
                            keyName: 'openai',
                            description: 'drafting',
                        },
                    ],
                },
            })
        )
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
        expect(api.apply).toHaveBeenCalledWith('plan-1')
    })

    it('does not go on with a bad name, a taken name or a long description', async () => {
        mount()
        await userEvent.click(await screen.findByRole('button', { name: 'Add a saved model' }))
        await userEvent.selectOptions(await screen.findByLabelText('Provider'), 'openai')
        const review = screen.getByRole('button', { name: 'Review the change' })
        const name = screen.getByLabelText('Name')
        await userEvent.type(name, 'has space')
        expect(review).toBeDisabled()
        expect(screen.getByText(/letters, digits/i)).toBeInTheDocument()
        await userEvent.clear(name)
        await userEvent.type(name, 'fast')
        expect(screen.getByText(/already/i)).toBeInTheDocument()
        await userEvent.clear(name)
        await userEvent.type(name, 'orchestrator')
        expect(screen.getByText(/reserved/i)).toBeInTheDocument()
        await userEvent.clear(name)
        await userEvent.type(name, 'fine')
        expect(review).toBeEnabled()
        await userEvent.type(screen.getByLabelText('Description'), 'x'.repeat(201))
        expect(review).toBeDisabled()
    })

    it('edits a profile: the name stays, the model changes', async () => {
        const { api } = mount()
        await choose('planner', 'Edit')
        expect(await screen.findByLabelText('Name')).toBeDisabled()
        await userEvent.click(await screen.findByRole('button', { name: /gpt-y/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Review the change' }))
        await waitFor(() =>
            expect(api.plan).toHaveBeenCalledWith({
                profiles: {
                    upsert: [
                        {
                            name: 'planner',
                            provider: 'openai',
                            model: 'gpt-y',
                            keyName: 'openai',
                            description: 'deep planning',
                        },
                    ],
                },
            })
        )
    })

    it('removes a profile after a confirmation', async () => {
        const { api } = mount()
        await choose('fast', 'Remove')
        expect(api.plan).not.toHaveBeenCalled()
        await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
        await waitFor(() =>
            expect(api.plan).toHaveBeenCalledWith({ profiles: { remove: ['fast'] } })
        )
    })

    it("shows the engine's reason when a role still uses the profile, and writes nothing", async () => {
        const api = phaseApi({
            plan: vi.fn(async () => {
                throw new RpcError(
                    '_saya/setup/plan',
                    -32002,
                    'profile planner is used by role plan'
                )
            }),
        })
        mount(api)
        await choose('planner', 'Remove')
        await userEvent.click(await screen.findByRole('button', { name: 'Remove' }))
        expect(await screen.findByText(/used by role plan/)).toBeInTheDocument()
        expect(api.apply).not.toHaveBeenCalled()
    })

    it('opens the form with what the provider page prefilled', async () => {
        mount(phaseApi(), { provider: 'openai', model: 'gpt-y' })
        expect(await screen.findByLabelText('Name')).toBeInTheDocument()
        expect(screen.getByLabelText('Provider')).toHaveValue('openai')
        expect(await modelField()).toHaveValue('gpt-y')
    })

    it('says so when the profile list cannot be read', async () => {
        mount(
            phaseApi({
                profiles: vi.fn(async () => {
                    throw new Error('engine said no')
                }),
            })
        )
        expect(await screen.findByRole('alert')).toHaveTextContent('engine said no')
    })
})
