import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { fakeKeys, v2Api } from '../../test/providers-fakes'
import type { OwnService } from '../providers/own-service'
import { ProvidersSection } from './ProvidersSection'

const ADDRESS = 'http://127.0.0.1:1439/v1'

function mount(saved: OwnService | undefined) {
    const api = v2Api({
        status: vi.fn(async () => ({
            configured: true,
            provider: 'openai_compatible',
            model: 'mine-small',
            endpointHost: '127.0.0.1',
            baseUrl: ADDRESS,
            keySource: 'none' as const,
            problems: [],
        })),
    })
    const keep = vi.fn()
    const page = { api, keys: fakeKeys(), restart: vi.fn(), service: { saved, keep } }
    render(<ProvidersSection page={page} onStartChat={vi.fn()} />)
    return { api, keep }
}

describe('Settings: a service at an address of one’s own', () => {
    it('is listed by its name, and its page shows what is saved', async () => {
        const { api } = mount({ name: 'My machine', baseUrl: ADDRESS })
        await userEvent.click(await screen.findByRole('button', { name: /My machine/ }))
        expect(await screen.findByRole('heading', { name: 'My machine' })).toBeVisible()
        expect(screen.getByLabelText('Name')).toHaveValue('My machine')
        expect(screen.getByLabelText('Base URL')).toHaveValue(ADDRESS)
        expect(screen.getByText('In use for new chats.')).toBeVisible()
        expect(screen.queryByText(/Fill in the connection details/)).toBeNull()
        await waitFor(() =>
            expect(api.models).toHaveBeenLastCalledWith(
                expect.objectContaining({ baseUrl: ADDRESS })
            )
        )
        for (const [asked] of vi.mocked(api.models!).mock.calls)
            expect(asked).toHaveProperty('baseUrl', ADDRESS)
    })

    it('keeps a name given later, once the change is saved', async () => {
        const { keep } = mount({ name: 'Old', baseUrl: 'http://elsewhere/v1' })
        await userEvent.click(await screen.findByRole('button', { name: /OpenAI-compatible/ }))
        expect(await screen.findByLabelText('Name')).toHaveValue('')
        await userEvent.type(screen.getByLabelText('Name'), 'Attic')
        await userEvent.click(screen.getByRole('button', { name: 'Use this provider' }))
        await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
        await waitFor(() => expect(keep).toHaveBeenCalledWith({ name: 'Attic', baseUrl: ADDRESS }))
    })
})
