import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { v2Api } from '../../test/providers-fakes'
import { mountDetail } from '../../test/providers-mount'

describe('Detail: the key already in use', () => {
    it('says which variable it is, and Replace opens an empty field', async () => {
        mountDetail({ id: 'anthropic' })
        expect(screen.getByText('Using the key from ANTHROPIC_API_KEY')).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Replace' }))
        expect(screen.getByLabelText('API key')).toHaveValue('')
    })

    it('says why the provider cannot be used yet', () => {
        mountDetail({ id: 'mistral' })
        expect(screen.getByText('Add a key to use this provider.')).toBeInTheDocument()
    })

    it('opens the field and puts the cursor in it when the key is refused', async () => {
        mountDetail({
            id: 'groq',
            api: v2Api({
                check: vi.fn(async () => ({
                    ok: false,
                    code: 'auth' as const,
                    message: 'HTTP 401',
                })),
            }),
        })
        await userEvent.click(screen.getByRole('button', { name: 'Test' }))
        const field = await screen.findByLabelText('API key')
        expect(field).toHaveFocus()
        expect(field).toHaveAccessibleDescription(/The key was not accepted.*Error 401/s)
    })
})
