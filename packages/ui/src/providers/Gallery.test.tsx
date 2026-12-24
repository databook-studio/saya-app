import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CATALOGUE } from '../../test/providers-fakes'
import { Gallery } from './Gallery'

function mount(over: Partial<Parameters<typeof Gallery>[0]> = {}) {
    const onSelect = vi.fn()
    render(<Gallery providers={CATALOGUE} activeId="openai" onSelect={onSelect} {...over} />)
    return { onSelect }
}

const group = (name: string) => within(screen.getByRole('region', { name }))

describe('Gallery', () => {
    it('groups providers as Popular, More providers, Custom endpoint and Cloud', () => {
        mount()
        expect(group('Popular').getAllByRole('listitem')).toHaveLength(3)
        expect(group('More providers').getByText('Groq')).toBeInTheDocument()
        expect(group('Custom endpoint').getByText('OpenAI-compatible endpoint')).toBeInTheDocument()
        expect(group('Cloud').getByText('Azure OpenAI')).toBeInTheDocument()
        expect(screen.queryByRole('region', { name: 'Local' })).toBeNull()
    })

    it('shows one state badge per row', () => {
        mount()
        expect(group('Popular').getByText('Active')).toBeInTheDocument()
        expect(group('Popular').getByText('Key in environment (ANTHROPIC_API_KEY)')).toBeVisible()
        expect(group('More providers').getByText('Connected')).toBeInTheDocument()
        expect(group('More providers').getByText('Not set')).toBeInTheDocument()
    })

    it('opens the detail of the row that was chosen', async () => {
        const { onSelect } = mount()
        await userEvent.click(screen.getByRole('button', { name: /Groq/ }))
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'groq' }))
    })

    it('lists a cloud route like any other: a button that opens its page, with no terminal note', async () => {
        const { onSelect } = mount()
        expect(screen.queryByText(/terminal/i)).toBeNull()
        await userEvent.click(group('Cloud').getByRole('button', { name: /Azure OpenAI/ }))
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'azure' }))
    })

    it('filters by name and hides the groups that have no match', async () => {
        mount()
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search providers' }), 'anth')
        expect(screen.getByRole('button', { name: /Anthropic/ })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /Groq/ })).toBeNull()
        expect(screen.queryByRole('region', { name: 'Cloud' })).toBeNull()
    })

    it('says so when nothing matches', async () => {
        mount()
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search providers' }), 'zzz')
        expect(screen.getByText('No provider matches “zzz”.')).toBeInTheDocument()
    })

    it('draws the local runtimes in the Local group, given what was typed', async () => {
        mount({ renderLocal: q => <p>local runtimes for “{q}”</p> })
        expect(group('Local').getByText('local runtimes for “”')).toBeInTheDocument()
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search providers' }), 'lm')
        expect(group('Local').getByText('local runtimes for “lm”')).toBeInTheDocument()
    })
})
