import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FAKE_KEY, fakeKeys } from '../../test/providers-fakes'
import { mountDetail } from '../../test/providers-mount'

afterEach(() => vi.unstubAllGlobals())

describe('Detail: key', () => {
    it('takes a key in a password field, stores it by name and empties the field', async () => {
        const { keys, onKeysChanged } = mountDetail({ id: 'mistral' })
        const field = screen.getByLabelText('API key') as HTMLInputElement
        expect(field).toHaveAttribute('type', 'password')
        await userEvent.type(field, FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Save key' }))
        await waitFor(() => expect(keys.store).toHaveBeenCalledWith('mistral', FAKE_KEY))
        expect(field.value).toBe('')
        expect(document.body.textContent).not.toContain(FAKE_KEY)
        expect(onKeysChanged).toHaveBeenCalled()
        expect(await screen.findByText(/key is stored/i)).toBeInTheDocument()
    })

    it('pastes from the clipboard into the field without keeping a copy in the page', async () => {
        vi.stubGlobal('navigator', { clipboard: { readText: async () => ` ${FAKE_KEY} ` } })
        const { keys } = mountDetail({ id: 'mistral' })
        await userEvent.click(screen.getByRole('button', { name: 'Paste from clipboard' }))
        expect((screen.getByLabelText('API key') as HTMLInputElement).value).toBe(FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Save key' }))
        await waitFor(() => expect(keys.store).toHaveBeenCalledWith('mistral', FAKE_KEY))
    })

    it('says so, without the key, when it could not be stored', async () => {
        const keys = fakeKeys()
        keys.store.mockRejectedValueOnce(new Error('denied'))
        mountDetail({ id: 'mistral', keys })
        await userEvent.type(screen.getByLabelText('API key'), FAKE_KEY)
        await userEvent.click(screen.getByRole('button', { name: 'Save key' }))
        expect(await screen.findByRole('alert')).toHaveTextContent(/could not be stored/)
        expect(document.body.textContent).not.toContain(FAKE_KEY)
    })

    it('shows a stored key as stored, with Replace and Remove, and no field until Replace', async () => {
        mountDetail({ id: 'openai' })
        expect(screen.getByText(/A key is stored in your Keychain/)).toBeInTheDocument()
        expect(screen.queryByLabelText('API key')).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Replace key' }))
        expect(screen.getByLabelText('API key')).toHaveValue('')
        expect(screen.getByRole('button', { name: 'Save key' })).toBeInTheDocument()
    })

    it('names the environment variable in use and says how to remove it', () => {
        mountDetail({ id: 'anthropic' })
        expect(
            screen.getByText(/Using ANTHROPIC_API_KEY from your environment/)
        ).toBeInTheDocument()
        expect(screen.getByText(/unset the variable/)).toBeInTheDocument()
        expect(screen.queryByLabelText('API key')).toBeNull()
        expect(screen.queryByRole('button', { name: 'Remove key' })).toBeNull()
    })

    it('removes a stored key only after a confirmation', async () => {
        const { keys, onKeysChanged } = mountDetail({ id: 'openai' })
        await userEvent.click(screen.getByRole('button', { name: 'Remove key' }))
        const confirm = within(await screen.findByRole('alertdialog'))
        await userEvent.click(confirm.getByRole('button', { name: 'Cancel' }))
        expect(keys.remove).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Remove key' }))
        await userEvent.click(
            within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' })
        )
        await waitFor(() => expect(keys.remove).toHaveBeenCalledWith('openai'))
        await waitFor(() => expect(onKeysChanged).toHaveBeenCalled())
        expect(await screen.findByLabelText('API key')).toBeInTheDocument()
    })

    it('removes a provider that is not in use, with its key, only after a confirmation', async () => {
        const { keys, onBack } = mountDetail({ id: 'groq' })
        expect(screen.queryByRole('button', { name: 'Remove key' })).toBeNull()
        await userEvent.click(screen.getByRole('button', { name: 'Remove provider' }))
        const confirm = within(await screen.findByRole('alertdialog'))
        expect(confirm.getByText(/stop working until you add a key again/)).toBeInTheDocument()
        await userEvent.click(confirm.getByRole('button', { name: 'Cancel' }))
        expect(keys.remove).not.toHaveBeenCalled()
        await userEvent.click(screen.getByRole('button', { name: 'Remove provider' }))
        await userEvent.click(
            within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' })
        )
        await waitFor(() => expect(keys.remove).toHaveBeenCalledWith('groq'))
        await waitFor(() => expect(onBack).toHaveBeenCalled())
    })

    it('stays on the page, and says so, when the key of a removed provider will not go', async () => {
        const keys = fakeKeys()
        keys.remove.mockRejectedValueOnce(new Error('denied'))
        const { onBack } = mountDetail({ id: 'groq', keys })
        await userEvent.click(screen.getByRole('button', { name: 'Remove provider' }))
        await userEvent.click(
            within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Remove' })
        )
        expect(await screen.findByRole('alert')).toHaveTextContent(/could not be removed/)
        expect(onBack).not.toHaveBeenCalled()
    })

    it('opens the key page of a provider that has one, by id only', async () => {
        const { keys } = mountDetail({ id: 'mistral' })
        await userEvent.click(screen.getByRole('button', { name: 'Get a key' }))
        expect(keys.openKeyPage).toHaveBeenCalledWith('mistral')
    })

    it('shows no key page link for a local runtime, a custom endpoint or a host without one', () => {
        mountDetail({ id: 'ollama' })
        expect(screen.queryByRole('button', { name: 'Get a key' })).toBeNull()
    })

    it('shows no link where the host cannot open pages', () => {
        const keys = { store: vi.fn(), remove: vi.fn() } as never
        mountDetail({ id: 'mistral', keys })
        expect(screen.queryByRole('button', { name: 'Get a key' })).toBeNull()
    })

    it('keeps the key field behind a checkbox for a provider that needs none', async () => {
        mountDetail({ id: 'ollama' })
        expect(screen.queryByLabelText('API key')).toBeNull()
        fireEvent.click(screen.getByLabelText('This endpoint needs an API key'))
        expect(screen.getByLabelText('API key')).toBeInTheDocument()
    })
})
