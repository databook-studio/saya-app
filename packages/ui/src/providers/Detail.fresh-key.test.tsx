import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { FAKE_KEY, v2Api } from '../../test/providers-fakes'
import { mountDetail } from '../../test/providers-mount'
import type { CheckCode } from '@saya/acp-client'

const failing = (code: CheckCode) =>
    v2Api({ check: vi.fn(async () => ({ ok: false, code, message: 'refused' })) })

const OFFER = { name: 'Remove the key you just saved' }

describe('Detail: a key that the check rejects', () => {
    it('offers to remove a key saved on this page, and removes that entry only', async () => {
        const { keys, onKeysChanged } = mountDetail({ id: 'mistral', api: failing('auth') })
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Test' }))
        await userEvent.click(await screen.findByRole('button', OFFER))
        await waitFor(() => expect(keys.remove).toHaveBeenCalledWith('mistral'))
        expect(onKeysChanged).toHaveBeenCalled()
        expect(screen.queryByRole('button', OFFER)).toBeNull()
        expect(await screen.findByLabelText('API key')).toBeInTheDocument()
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })

    it('offers it after Save key too', async () => {
        mountDetail({ id: 'mistral', api: failing('auth') })
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Save key' }))
        await screen.findByText(/Key kept in Keychain/)
        await userEvent.click(screen.getByRole('button', { name: 'Test' }))
        expect(await screen.findByRole('button', OFFER)).toBeInTheDocument()
    })

    it('does not offer it for a key that was stored before this page opened', async () => {
        mountDetail({ id: 'groq', api: failing('auth') })
        await userEvent.click(screen.getByRole('button', { name: 'Test' }))
        await screen.findByRole('alert')
        expect(screen.queryByRole('button', OFFER)).toBeNull()
    })

    it('does not offer it for another kind of failure or for success', async () => {
        const { unmount } = mountDetail({ id: 'mistral', api: failing('network') })
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Test' }))
        await screen.findByRole('alert')
        expect(screen.queryByRole('button', OFFER)).toBeNull()
        unmount()
        mountDetail({ id: 'mistral' })
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Test' }))
        await screen.findByText('Mistral answered.')
        expect(screen.queryByRole('button', OFFER)).toBeNull()
    })

    it('says so when the key could not be removed', async () => {
        const keys = {
            store: vi.fn(async () => undefined),
            remove: vi.fn(async () => {
                throw new Error('denied')
            }),
        }
        mountDetail({ id: 'mistral', api: failing('auth'), keys: keys as never })
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Test' }))
        await userEvent.click(await screen.findByRole('button', OFFER))
        expect(await screen.findByText(/could not be removed/)).toBeInTheDocument()
    })
})
