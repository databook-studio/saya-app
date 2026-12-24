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
    it('offers Popular first, then what runs on this computer, then all the others', () => {
        mount()
        expect(screen.getAllByRole('region').map(r => r.querySelector('h3')?.textContent)).toEqual([
            'Popular',
            'On this computer',
            'All providers',
        ])
        expect(group('Popular').getAllByRole('listitem')).toHaveLength(2)
        expect(group('On this computer').getByText('Ollama')).toBeInTheDocument()
        const rest = group('All providers')
            .getAllByRole('listitem')
            .map(li => li.querySelector('.saya-provider-name')?.textContent)
        expect(rest.slice(0, 2)).toEqual(['Groq', 'Mistral'])
        expect(rest.at(-1)).toBe('OpenAI-compatible endpoint')
    })

    it('says what each needs, and marks the ones already set up', () => {
        mount()
        expect(group('Popular').getByText('In use')).toBeInTheDocument()
        expect(group('Popular').getByText('Key in environment (ANTHROPIC_API_KEY)')).toBeVisible()
        expect(group('All providers').getByText('Connected')).toBeInTheDocument()
        expect(screen.queryByText('Not set')).toBeNull()
        expect(group('On this computer').getByText('Runs on this computer')).toBeInTheDocument()
        expect(group('Popular').getAllByText('API key')).toHaveLength(2)
        expect(group('All providers').getAllByText('Company sign-in')).toHaveLength(2)
        expect(group('All providers').getByText('Your own address')).toBeInTheDocument()
    })

    it('opens the detail of the row that was chosen', async () => {
        const { onSelect } = mount()
        await userEvent.click(screen.getByRole('button', { name: /Groq/ }))
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'groq' }))
    })

    it('lists a cloud route like any other: a button that opens its page, with no terminal note', async () => {
        const { onSelect } = mount()
        expect(screen.queryByText(/terminal/i)).toBeNull()
        await userEvent.click(group('All providers').getByRole('button', { name: /Azure OpenAI/ }))
        expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'azure' }))
    })

    it('filters by name and hides the groups that have no match', async () => {
        mount()
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search providers' }), 'anth')
        expect(screen.getByRole('button', { name: /Anthropic/ })).toBeInTheDocument()
        expect(screen.queryByRole('button', { name: /Groq/ })).toBeNull()
        expect(screen.queryByRole('region', { name: 'All providers' })).toBeNull()
    })

    it('says so when nothing matches', async () => {
        mount()
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search providers' }), 'zzz')
        expect(screen.getByText('No provider matches “zzz”.')).toBeInTheDocument()
    })

    it('draws the local runtimes under On this computer, given what was typed', async () => {
        mount({ renderLocal: q => <p>local runtimes for “{q}”</p> })
        expect(group('On this computer').getByText('local runtimes for “”')).toBeInTheDocument()
        await userEvent.type(screen.getByRole('searchbox', { name: 'Search providers' }), 'lm')
        expect(group('On this computer').getByText('local runtimes for “lm”')).toBeInTheDocument()
    })
})
