import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { SetupModels } from '@saya/acp-client'
import type { SelectOption } from '../state/modes'
import { ModelPopover, type ModelCatalogue } from './ModelPopover'
import { ModelPrefsContext, type ModelPrefs } from './model-prefs'

const select = (id: string, current: string, values: Array<[string, string]>): SelectOption => ({
    type: 'select',
    id,
    name: id,
    currentValue: current,
    options: values.map(([value, name]) => ({ value, name })),
})

const model = select('model', 'a', [
    ['a', 'Model A'],
    ['b', 'Model B'],
])
const provider = select('provider', 'ollama', [
    ['ollama', 'Ollama'],
    ['anthropic', 'Anthropic'],
])

const FACTS: Record<string, SetupModels> = {
    ollama: {
        live: true,
        models: [
            {
                id: 'a',
                contextWindow: 128000,
                images: true,
                tools: true,
                reasoning: true,
                price: { input: 1.5, output: 6 },
                source: 'live',
            },
        ],
    },
    anthropic: {
        live: false,
        models: [
            { id: 'claude-x', contextWindow: 200000, source: 'catalogue' },
            { id: 'claude-y', source: 'catalogue' },
        ],
    },
}

function prefs(over: Partial<ModelPrefs> = {}): ModelPrefs {
    return {
        favourites: new Set(),
        hidden: new Set(),
        toggleFavourite: vi.fn(),
        toggleHidden: vi.fn(),
        ...over,
    }
}

function mount(
    over: {
        provider?: SelectOption | undefined
        running?: boolean
        busy?: boolean
        facts?: ModelCatalogue['facts']
        prefs?: ModelPrefs | undefined
    } = {}
) {
    const onModel = vi.fn()
    const catalogue: ModelCatalogue = {
        facts: over.facts ?? vi.fn(async (p?: string) => FACTS[p ?? 'ollama']),
        choose: vi.fn(),
    }
    const view = render(
        <ModelPrefsContext.Provider value={'prefs' in over ? over.prefs : prefs()}>
            <ModelPopover
                model={model}
                provider={'provider' in over ? over.provider : provider}
                running={over.running ?? false}
                busy={over.busy ?? false}
                onModel={onModel}
                catalogue={catalogue}
            />
        </ModelPrefsContext.Provider>
    )
    return { onModel, catalogue, ...view }
}

const trigger = () => screen.getByRole('button', { name: /^Model/ })
const open = async () => {
    await userEvent.click(trigger())
    return screen.findByRole('listbox', { name: 'Models' })
}
const option = (name: RegExp | string) => screen.getByRole('option', { name })

describe('ModelPopover', () => {
    it('shows the current model on its button and lists nothing until opened', () => {
        mount()
        expect(trigger()).toHaveTextContent('Model A')
        expect(screen.queryByRole('listbox')).toBeNull()
    })

    it('groups the models by provider, the session provider first, the current one checked', async () => {
        mount()
        const list = await open()
        const groups = within(list).getAllByRole('group')
        expect(groups.map(g => g.getAttribute('aria-label'))).toEqual(['Ollama', 'Anthropic'])
        expect(option(/Model A/)).toHaveAttribute('aria-selected', 'true')
        expect(option(/Model B/)).toHaveAttribute('aria-selected', 'false')
        expect(await screen.findByRole('option', { name: /claude-x/ })).toBeInTheDocument()
    })

    it('shows each model its facts: context, vision, tools, reasoning, price', async () => {
        mount()
        await open()
        const a = option(/Model A/)
        for (const fact of [
            '128k context',
            'Vision',
            'Tools',
            'Reasoning',
            '$1.5 in / $6 out per million tokens',
        ])
            expect(within(a).getByText(fact)).toBeInTheDocument()
        expect(await screen.findByText('200k context')).toBeInTheDocument()
    })

    it('hides the other providers when the engine offers no provider option', async () => {
        mount({ provider: undefined })
        const list = await open()
        expect(within(list).getAllByRole('group')).toHaveLength(1)
        expect(screen.queryByText('Anthropic')).toBeNull()
    })

    it('chooses a model of the session provider with the plain model change', async () => {
        const { onModel, catalogue } = mount()
        await open()
        await userEvent.click(option(/Model B/))
        expect(onModel).toHaveBeenCalledWith('b')
        expect(catalogue.choose).not.toHaveBeenCalled()
        await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
    })

    it("chooses another provider's model by switching the provider first", async () => {
        const { onModel, catalogue } = mount()
        await open()
        await userEvent.click(await screen.findByRole('option', { name: /claude-y/ }))
        expect(catalogue.choose).toHaveBeenCalledWith('anthropic', 'claude-y')
        expect(onModel).not.toHaveBeenCalled()
    })

    it('does nothing when the current model is chosen again', async () => {
        const { onModel, catalogue } = mount()
        await open()
        await userEvent.click(option(/Model A/))
        expect(onModel).not.toHaveBeenCalled()
        expect(catalogue.choose).not.toHaveBeenCalled()
    })

    it('searches by model or provider name', async () => {
        mount()
        await open()
        await screen.findByRole('option', { name: /claude-x/ })
        const search = screen.getByRole('combobox', { name: 'Search models' })
        await userEvent.type(search, 'claude-y')
        expect(screen.queryByRole('option', { name: /Model A/ })).toBeNull()
        expect(screen.getByRole('option', { name: /claude-y/ })).toBeInTheDocument()
        await userEvent.clear(search)
        await userEvent.type(search, 'ollama')
        expect(screen.getByRole('option', { name: /Model B/ })).toBeInTheDocument()
        expect(screen.queryByRole('option', { name: /claude/ })).toBeNull()
        await userEvent.clear(search)
        await userEvent.type(search, 'zzz')
        expect(screen.getByText('No model matches “zzz”.')).toBeInTheDocument()
    })

    it('is driven by the keyboard: arrows move, Enter chooses, Escape closes', async () => {
        const { onModel } = mount()
        await open()
        const search = screen.getByRole('combobox', { name: 'Search models' })
        expect(search).toHaveFocus()
        await userEvent.keyboard('{ArrowDown}')
        expect(search).toHaveAttribute('aria-activedescendant', option(/Model B/).id)
        await userEvent.keyboard('{ArrowUp}{ArrowUp}')
        expect(search).toHaveAttribute('aria-activedescendant', option(/Model A/).id)
        await screen.findByRole('option', { name: /claude-y/ })
        await userEvent.keyboard('{End}')
        const last = screen.getAllByRole('option').at(-1)!
        expect(search).toHaveAttribute('aria-activedescendant', last.id)
        await userEvent.keyboard('{Home}{ArrowDown}{Enter}')
        expect(onModel).toHaveBeenCalledWith('b')
        await open()
        await userEvent.keyboard('{Escape}')
        await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull())
        expect(trigger()).toHaveFocus()
    })

    it('says to wait while a turn runs, and offers no other provider then', async () => {
        const { catalogue } = mount({ running: true })
        await open()
        expect(screen.getByText('Wait for the turn to finish')).toBeInTheDocument()
        const claude = await screen.findByRole('option', { name: /claude-x/ })
        expect(claude).toHaveAttribute('aria-disabled', 'true')
        await userEvent.click(claude)
        expect(catalogue.choose).not.toHaveBeenCalled()
        // The session's own models stay choosable.
        expect(option(/Model B/)).not.toHaveAttribute('aria-disabled', 'true')
        await userEvent.click(screen.getByRole('combobox', { name: 'Search models' }))
        await userEvent.keyboard('{End}')
        expect(screen.getByRole('combobox', { name: 'Search models' })).toHaveAttribute(
            'aria-activedescendant',
            option(/Model B/).id
        )
    })

    it('says nothing about waiting when only one provider is offered', async () => {
        mount({ running: true, provider: undefined })
        await open()
        expect(screen.queryByText('Wait for the turn to finish')).toBeNull()
    })

    it('stars a model and keeps the star in the app preferences', async () => {
        const p = prefs({ favourites: new Set(['ollama/b']) })
        mount({ prefs: p })
        await open()
        expect(screen.getByRole('button', { name: 'Favourite Model B' })).toHaveAttribute(
            'aria-pressed',
            'true'
        )
        await userEvent.click(screen.getByRole('button', { name: 'Favourite Model A' }))
        expect(p.toggleFavourite).toHaveBeenCalledWith('ollama/a')
    })

    it('lists the starred model first', async () => {
        mount({ prefs: prefs({ favourites: new Set(['ollama/b']) }) })
        await open()
        const names = screen.getAllByRole('option').map(o => o.textContent)
        expect(names[0]).toMatch(/Model B/)
    })

    it('hides a model, and shows the hidden ones again on request', async () => {
        const p = prefs({ hidden: new Set(['ollama/b']) })
        mount({ prefs: p })
        await open()
        expect(screen.queryByRole('option', { name: /Model B/ })).toBeNull()
        await userEvent.click(await screen.findByRole('button', { name: 'Hide claude-x' }))
        expect(p.toggleHidden).toHaveBeenCalledWith('anthropic/claude-x')
        await userEvent.click(screen.getByRole('button', { name: 'Show hidden (1)' }))
        expect(screen.getByRole('option', { name: /Model B/ })).toBeInTheDocument()
        await userEvent.click(screen.getByRole('button', { name: 'Unhide Model B' }))
        expect(p.toggleHidden).toHaveBeenLastCalledWith('ollama/b')
    })

    it('never offers to hide the model in use', async () => {
        mount()
        await open()
        expect(screen.queryByRole('button', { name: 'Hide Model A' })).toBeNull()
        expect(screen.getByRole('button', { name: 'Hide Model B' })).toBeInTheDocument()
    })

    it('has no star or hide controls where the app keeps no preferences', async () => {
        mount({ prefs: undefined })
        await open()
        expect(screen.queryByRole('button', { name: /Favourite|Hide/ })).toBeNull()
    })

    it('says a provider is loading, then that it has no list when the engine cannot give one', async () => {
        let release: (value: SetupModels | undefined) => void = () => undefined
        const facts = vi.fn((p?: string) =>
            p === 'anthropic'
                ? new Promise<SetupModels | undefined>(resolve => (release = resolve))
                : Promise.resolve(FACTS.ollama)
        )
        mount({ facts })
        await open()
        expect(
            within(screen.getByRole('group', { name: 'Anthropic' })).getByText('Loading models…')
        ).toBeInTheDocument()
        release(undefined)
        expect(await screen.findByText('No model list for Anthropic.')).toBeInTheDocument()
    })

    it('is shut while the engine confirms a change', () => {
        mount({ busy: true })
        expect(trigger()).toBeDisabled()
    })

    it("asks for each provider's models only when opened, and not twice", async () => {
        const { catalogue } = mount()
        expect(catalogue.facts).not.toHaveBeenCalled()
        await open()
        await screen.findByRole('option', { name: /claude-x/ })
        expect(catalogue.facts).toHaveBeenCalledTimes(2)
        await userEvent.keyboard('{Escape}')
        await open()
        expect(catalogue.facts).toHaveBeenCalledTimes(2)
    })
})
