import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeKeys, v1Api, v2Api } from '../../test/providers-fakes'
import type { SetupApi } from '../setup/types'
import { ProvidersSection } from './ProvidersSection'

function mount(api: SetupApi) {
    const restart = vi.fn()
    render(<ProvidersSection onStartChat={vi.fn()} page={{ api, keys: fakeKeys(), restart }} />)
    return { restart }
}

describe('Settings > Providers: Advanced', () => {
    it('offers the advanced settings on a v2 engine and restarts the engine after a save', async () => {
        const api = v2Api()
        const { restart } = mount(api)
        await userEvent.click(await screen.findByRole('button', { name: 'Advanced settings' }))
        await userEvent.selectOptions(await screen.findByLabelText('API style'), 'responses')
        await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(restart).toHaveBeenCalledTimes(1))
        expect(api.plan).toHaveBeenCalledWith({ settings: { 'ai.api': 'responses' } })
    })

    it('offers nothing of the kind on an engine that has no settings request', async () => {
        mount(v1Api())
        await screen.findByRole('button', { name: 'Add a provider' })
        expect(screen.queryByRole('button', { name: 'Advanced settings' })).toBeNull()
    })
})
