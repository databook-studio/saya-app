import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SetupPlan, SetupStatus, WebSearchChange, WebSearchStatus } from '@saya/acp-client'
import type { WebSearchConfig } from './types'
import { WebSearchPage } from './WebSearchPage'

const BRAVE: WebSearchStatus = {
    provider: 'brave',
    endpoint: 'https://api.search.brave.com/res/v1/web/search',
    key: { kind: 'keyring', name: 'web_search.brave', resolves: true },
    layer: 'user',
    editable: true,
}

function fake(webSearch?: WebSearchStatus) {
    const api = {
        services: ['searxng', 'brave'],
        keys: { store: vi.fn(async () => {}), remove: vi.fn(async () => {}) },
        status: vi.fn(async (): Promise<SetupStatus> => ({
            configured: true,
            keySource: 'none',
            problems: [],
            ...(webSearch ? { webSearch } : {}),
        })),
        plan: vi.fn(async (_: WebSearchChange): Promise<SetupPlan> => ({
            planId: 'plan-1',
            file: 'c',
            created: false,
            changes: [],
        })),
        apply: vi.fn(async () => {}),
        test: vi.fn(async () => ({ ok: true, results: 3 })),
    } satisfies WebSearchConfig
    return api
}

async function open(current?: WebSearchStatus) {
    const api = fake(current)
    const view = render(<WebSearchPage api={api} />)
    await screen.findByLabelText('Service').catch(() => screen.findByText(/stronger setting/))
    return { api, user: userEvent.setup(), ...view }
}

describe('WebSearchPage', () => {
    it('says where searches go, stores the key, tests, and writes only on Save', async () => {
        const { api, user } = await open()
        await user.selectOptions(screen.getByLabelText('Service'), 'brave')
        expect(screen.getByText(/your search words go to Brave/)).toBeInTheDocument()
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
        await user.type(screen.getByLabelText('API key'), 'brave-secret')
        await user.click(screen.getByRole('button', { name: 'Test' }))
        expect(await screen.findByText('It works: 3 results')).toBeInTheDocument()
        expect(api.keys.store).toHaveBeenCalledWith('web_search.brave', 'brave-secret')
        expect(api.plan).toHaveBeenCalledWith({ provider: 'brave', keyName: 'web_search.brave' })
        expect(api.apply).not.toHaveBeenCalled()
        expect(document.body.innerHTML).not.toContain('brave-secret')
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(api.apply).toHaveBeenCalledWith('plan-1'))
    })

    it('takes back a key that was only tried', async () => {
        const { api, user, unmount } = await open()
        await user.selectOptions(screen.getByLabelText('Service'), 'brave')
        await user.type(screen.getByLabelText('API key'), 'k')
        await user.click(screen.getByRole('button', { name: 'Test' }))
        await screen.findByText('It works: 3 results')
        unmount()
        expect(api.keys.remove).toHaveBeenCalledWith('web_search.brave')
    })

    it('leaves judging the address to the engine, and shows its refusal', async () => {
        const { api, user } = await open()
        await user.selectOptions(screen.getByLabelText('Service'), 'searxng')
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
        api.plan.mockRejectedValueOnce(new Error('endpoint must be an https URL'))
        await user.type(screen.getByLabelText('Address'), 'http://s.example/search')
        await user.click(screen.getByRole('button', { name: 'Save' }))
        expect(await screen.findByText(/must be an https URL/)).toBeInTheDocument()
        expect(api.apply).not.toHaveBeenCalled()
        // It is not about another service.
        await user.selectOptions(screen.getByLabelText('Service'), 'brave')
        expect(screen.queryByText(/must be an https URL/)).toBeNull()
        await user.selectOptions(screen.getByLabelText('Service'), 'searxng')
        await user.clear(screen.getByLabelText('Address'))
        await user.type(screen.getByLabelText('Address'), 'https://s.example/search')
        await user.click(screen.getByRole('button', { name: 'Save' }))
        await waitFor(() => expect(api.apply).toHaveBeenCalled())
        expect(api.plan).toHaveBeenLastCalledWith({
            provider: 'searxng',
            endpoint: 'https://s.example/search',
        })
        expect(api.keys.store).not.toHaveBeenCalled()
    })

    async function replace(user: ReturnType<typeof userEvent.setup>) {
        await user.click(screen.getByRole('button', { name: 'Replace key' }))
        await user.type(screen.getByLabelText('API key'), 'new-key')
        await user.click(screen.getByRole('button', { name: 'Test' }))
        await screen.findByText('It works: 3 results')
    }

    it('keeps the saved key while a replacement is only tried', async () => {
        const { api, user, unmount } = await open(BRAVE)
        await replace(user)
        expect(api.keys.store).toHaveBeenCalledExactlyOnceWith('web_search.brave.2', 'new-key')
        expect(api.plan).toHaveBeenLastCalledWith({
            provider: 'brave',
            keyName: 'web_search.brave.2',
        })
        unmount()
        expect(api.keys.remove).toHaveBeenCalledExactlyOnceWith('web_search.brave.2')
    })

    it('deletes the old key only when the replacement is saved and the person says so', async () => {
        const { api, user, unmount } = await open(BRAVE)
        await replace(user)
        await user.click(screen.getByRole('button', { name: 'Save' }))
        const ask = await screen.findByRole('alertdialog', { name: 'Delete the old search key?' })
        expect(api.keys.remove).not.toHaveBeenCalled()
        await user.click(within(ask).getByRole('button', { name: 'Delete' }))
        expect(api.keys.remove).toHaveBeenCalledExactlyOnceWith('web_search.brave')
        unmount()
        expect(api.keys.remove).toHaveBeenCalledTimes(1)
    })

    it('removes after asking, and asks separately about the key', async () => {
        const { api, user } = await open(BRAVE)
        expect(screen.getByText('In use: Brave Search')).toBeInTheDocument()
        await user.click(screen.getByRole('button', { name: 'Remove' }))
        await user.click(
            within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Remove' })
        )
        const key = await screen.findByRole('alertdialog', { name: 'Delete the search key too?' })
        expect(api.plan).toHaveBeenCalledWith({ remove: true })
        await user.click(within(key).getByRole('button', { name: 'Delete' }))
        expect(api.keys.remove).toHaveBeenCalledWith('web_search.brave')
    })

    it('offers nothing to change where a stronger setting decides', async () => {
        await open({ ...BRAVE, layer: 'env', editable: false })
        expect(screen.getByText(/stronger setting/)).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: 'Save' })).not.toBeInTheDocument()
    })
})

describe('a search service on this computer', () => {
    it('is said to be out of reach before the address is asked for', async () => {
        const user = userEvent.setup()
        render(<WebSearchPage api={fake()} />)
        await user.selectOptions(await screen.findByLabelText('Service'), 'searxng')
        const note = screen.getByText(
            /runs on this computer cannot be used yet, over http or https/
        )
        const field = screen.getByLabelText('Address')
        expect(note.compareDocumentPosition(field)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
        expect(field).toHaveAccessibleDescription(/cannot be used yet/)
    })
})
