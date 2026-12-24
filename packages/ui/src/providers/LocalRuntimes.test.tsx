import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { v2Api } from '../../test/providers-fakes'
import type { SetupApiV2 } from '../setup/types'
import { LocalRuntimes } from './LocalRuntimes'

function mount(
    over: { api?: SetupApiV2; list?: string[]; query?: string; noHosts?: boolean } = {}
) {
    const api = over.api ?? (v2Api() as SetupApiV2)
    const set = vi.fn()
    const onSelect = vi.fn()
    render(
        <LocalRuntimes
            api={api}
            hosts={over.noHosts ? undefined : { list: over.list ?? [], set }}
            query={over.query ?? ''}
            onSelect={onSelect}
        />
    )
    return { api, set, onSelect }
}

const advanced = () => userEvent.click(screen.getByRole('button', { name: 'Advanced settings' }))

describe('LocalRuntimes', () => {
    it('lists what was found with the model count and when it was checked', async () => {
        mount()
        expect(await screen.findByText('Ollama')).toBeInTheDocument()
        expect(screen.getByText(/2 models · checked /)).toBeInTheDocument()
        expect(screen.getByText(/1 model · checked /)).toBeInTheDocument()
        expect(screen.getByText('http://localhost:11434')).toBeInTheDocument()
    })

    it('looks again on request', async () => {
        const { api } = mount()
        await screen.findByText('Ollama')
        await userEvent.click(screen.getByRole('button', { name: 'Check again' }))
        await waitFor(() => expect(api.local).toHaveBeenCalledTimes(2))
    })

    it('hands the chosen runtime to the page', async () => {
        const { onSelect } = mount()
        await userEvent.click(await screen.findByRole('button', { name: /LM Studio/ }))
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'lmstudio' }))
    })

    it('narrows the list by what was typed in the search box', async () => {
        mount({ query: 'lm' })
        expect(await screen.findByText('LM Studio')).toBeInTheDocument()
        expect(screen.queryByText('Ollama')).toBeNull()
    })

    it('says when nothing is running', async () => {
        mount({ api: v2Api({ local: vi.fn(async () => ({ runtimes: [] })) }) as SetupApiV2 })
        expect(await screen.findByText(/No local runtime found/)).toBeInTheDocument()
    })

    it('shows a failed look as a message, not a crash', async () => {
        mount({
            api: v2Api({
                local: vi.fn(async () => {
                    throw new Error('boom')
                }),
            }) as SetupApiV2,
        })
        expect(await screen.findByRole('alert')).toHaveTextContent(/boom|Something went wrong/)
    })

    it('looks on the extra hosts too', async () => {
        const { api } = mount({ list: ['http://127.0.0.1:11435'] })
        await screen.findByText('Ollama')
        expect(api.local).toHaveBeenCalledWith(['http://127.0.0.1:11435'])
    })

    it('adds a host on this computer and refuses any other scheme', async () => {
        const { set } = mount()
        await screen.findByText('Ollama')
        await advanced()
        const field = screen.getByLabelText('Add a host')
        await userEvent.type(field, 'ftp://nas:11434')
        await userEvent.click(screen.getByRole('button', { name: 'Add host' }))
        expect(set).not.toHaveBeenCalled()
        expect(screen.getByText(/address on this computer/)).toBeInTheDocument()
        await userEvent.clear(field)
        await userEvent.type(field, 'http://127.0.0.1:11435')
        await userEvent.click(screen.getByRole('button', { name: 'Add host' }))
        expect(set).toHaveBeenCalledWith(['http://127.0.0.1:11435'])
    })

    it.each(['http://192.168.1.20:11434', 'http://nas:11434', 'https://example.com'])(
        'refuses %s and points a computer on the network to the custom endpoint',
        async address => {
            const { set } = mount()
            await screen.findByText('Ollama')
            await advanced()
            await userEvent.type(screen.getByLabelText('Add a host'), address)
            await userEvent.click(screen.getByRole('button', { name: 'Add host' }))
            expect(set).not.toHaveBeenCalled()
            expect(screen.getByRole('alert')).toHaveTextContent(/OpenAI-compatible endpoint/)
        }
    )

    it.each(['http://localhost:1234', 'http://127.0.0.1:1234', 'http://[::1]:1234'])(
        'adds %s',
        async address => {
            const { set } = mount()
            await screen.findByText('Ollama')
            await advanced()
            await userEvent.click(screen.getByLabelText('Add a host'))
            await userEvent.paste(address)
            await userEvent.click(screen.getByRole('button', { name: 'Add host' }))
            expect(set).toHaveBeenCalledWith([address])
        }
    )

    it('refuses a host that has a password in it', async () => {
        const { set } = mount()
        await screen.findByText('Ollama')
        await advanced()
        await userEvent.type(screen.getByLabelText('Add a host'), 'http://u:p@nas:11434')
        await userEvent.click(screen.getByRole('button', { name: 'Add host' }))
        expect(set).not.toHaveBeenCalled()
    })

    it('keeps at most four hosts', async () => {
        mount({
            list: [
                'http://localhost:1',
                'http://localhost:2',
                'http://localhost:3',
                'http://localhost:4',
            ],
        })
        await screen.findByText('Ollama')
        expect(screen.getByLabelText('Add a host')).toBeDisabled()
        expect(screen.getByText(/up to 4 hosts/)).toBeInTheDocument()
    })

    it('removes a host', async () => {
        const { set } = mount({ list: ['http://localhost:1', 'http://localhost:2'] })
        await screen.findByText('Ollama')
        await userEvent.click(screen.getByRole('button', { name: 'Remove http://localhost:1' }))
        expect(set).toHaveBeenCalledWith(['http://localhost:2'])
    })

    it('offers no host field where the app keeps no preferences', async () => {
        mount({ noHosts: true })
        await screen.findByText('Ollama')
        expect(screen.queryByLabelText('Add a host')).toBeNull()
    })
})
