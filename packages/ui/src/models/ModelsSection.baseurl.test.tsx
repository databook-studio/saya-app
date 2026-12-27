import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ProfilesInfo } from '@saya/acp-client'
import { INFO, phaseApi } from '../../test/models-fakes'
import { ModelsSection } from './ModelsSection'

const GATEWAY = 'https://gw.example.com/v1'

const info: ProfilesInfo = {
    ...INFO,
    profiles: [
        {
            name: 'gateway',
            provider: 'openai_compatible',
            model: 'mine-1',
            endpointHost: 'gw.example.com',
            baseUrl: GATEWAY,
            layer: 'user',
            editable: true,
            usable: true,
        },
        ...INFO.profiles,
    ],
}

function mount() {
    const api = phaseApi({}, info)
    render(<ModelsSection page={{ api, keys: undefined as never, restart: vi.fn() }} />)
    return api
}

async function edit(name: string) {
    await userEvent.click(await screen.findByRole('button', { name: `Actions for ${name}` }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Edit' }))
}

describe('Settings > Models: editing a custom-endpoint profile', () => {
    it('shows the address it already has, so it is not retyped', async () => {
        mount()
        await edit('gateway')
        expect(await screen.findByLabelText('Base URL')).toHaveValue(GATEWAY)
    })

    it('sends the same address back when only the model changes', async () => {
        const api = mount()
        await edit('gateway')
        const model = await screen.findByLabelText('Model', { selector: 'input' })
        await userEvent.clear(model)
        await userEvent.type(model, 'mine-2')
        await userEvent.click(screen.getByRole('button', { name: 'Review the change' }))
        await waitFor(() =>
            expect(api.plan).toHaveBeenCalledWith({
                profiles: {
                    upsert: [
                        expect.objectContaining({
                            name: 'gateway',
                            model: 'mine-2',
                            baseUrl: GATEWAY,
                        }),
                    ],
                },
            })
        )
    })

    it('leaves the address empty for a profile that has none', async () => {
        mount()
        await edit('planner')
        expect(screen.queryByLabelText('Base URL')).toBeNull()
    })
})
