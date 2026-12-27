import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { mountDetail } from '../../test/providers-mount'

describe('provider page: Save as profile', () => {
    it('hands the provider and model on the page to the profile form', async () => {
        const onSaveAsProfile = vi.fn()
        mountDetail({ id: 'openai', onSaveAsProfile })
        await userEvent.click(await screen.findByRole('button', { name: /gpt-y/ }))
        await userEvent.click(screen.getByRole('button', { name: 'Add to saved models…' }))
        await waitFor(() =>
            expect(onSaveAsProfile).toHaveBeenCalledWith({ provider: 'openai', model: 'gpt-y' })
        )
    })

    it('carries a custom address along', async () => {
        const onSaveAsProfile = vi.fn()
        mountDetail({
            id: 'openai_compatible',
            onSaveAsProfile,
            prefill: { baseUrl: 'https://gw.example.test/v1', model: 'm-1' },
        })
        await userEvent.click(screen.getByRole('button', { name: 'Add to saved models…' }))
        await waitFor(() =>
            expect(onSaveAsProfile).toHaveBeenCalledWith({
                provider: 'openai_compatible',
                model: 'm-1',
                baseUrl: 'https://gw.example.test/v1',
            })
        )
    })

    it('is not offered where profiles are not (first run, or an engine without them)', () => {
        mountDetail({ id: 'openai' })
        expect(screen.queryByRole('button', { name: 'Add to saved models…' })).toBeNull()
    })

    it('waits for a model, like the other buttons', () => {
        mountDetail({ id: 'mistral', onSaveAsProfile: vi.fn(), prefill: { model: '' } })
        expect(screen.getByRole('button', { name: 'Add to saved models…' })).toBeDisabled()
    })
})
