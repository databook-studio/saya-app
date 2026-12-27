import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { emptySession } from '../state/session-view'
import type { SessionView } from '../state/types'
import { ModelControl } from './ModelControl'

const model = {
    type: 'select' as const,
    id: 'model',
    name: 'Model',
    currentValue: 'deepseek/v4.1-flash-1214',
    options: [
        { value: 'deepseek/v4.1-flash-1214', name: 'deepseek/v4.1-flash-1214' },
        {
            value: 'openai/gpt-4o-mini',
            name: 'openai/gpt-4o-mini',
            facts: { contextWindow: 128000, reasoning: true, priceIn: 0.15, priceOut: 0.6 },
        },
    ],
}
const profile = {
    type: 'select' as const,
    id: 'profile',
    name: 'Profile',
    category: 'model',
    currentValue: 'deepseek-1214',
    options: [
        { value: 'deepseek-1214', name: 'deepseek-1214' },
        { value: 'fast', name: 'fast' },
    ],
}
const effort = {
    type: 'select' as const,
    id: 'effort',
    name: 'Effort',
    currentValue: 'adaptive',
    options: ['adaptive', 'low', 'medium', 'high'].map(v => ({ value: v, name: v })),
}
const session = (...configOptions: SessionView['configOptions']): SessionView => ({
    ...emptySession('s1', '/w'),
    configOptions,
})
const noop = { onModel: vi.fn(), onEffort: vi.fn(), onProfile: vi.fn() }

describe('ModelControl: the button', () => {
    it('shows the short model name, with the full id as its tooltip', () => {
        render(<ModelControl session={session(model)} {...noop} />)
        const button = screen.getByRole('button', { name: 'Model: v4.1-flash-1214' })
        expect(button).toHaveAttribute('title', 'deepseek/v4.1-flash-1214')
    })

    it('puts the profile in front when the engine offers one', () => {
        render(<ModelControl session={session(model, profile)} {...noop} />)
        expect(
            screen.getByRole('button', { name: 'Model: deepseek-1214 · v4.1-flash-1214' })
        ).toBeInTheDocument()
    })

    it('is absent without a model option and locks while a change is pending', () => {
        const { rerender } = render(<ModelControl session={session()} {...noop} />)
        expect(screen.queryByRole('button')).toBeNull()
        rerender(<ModelControl session={{ ...session(model), settingsPending: true }} {...noop} />)
        expect(screen.getByRole('button', { name: /^Model/ })).toBeDisabled()
    })
})

describe('ModelControl: effort', () => {
    it('is a labelled select right after the model button, only when offered', async () => {
        const { rerender } = render(<ModelControl session={session(model)} {...noop} />)
        expect(screen.queryByRole('combobox', { name: 'Reasoning effort' })).toBeNull()
        rerender(<ModelControl session={session(model, effort)} {...noop} />)
        const select = screen.getByRole('combobox', { name: 'Reasoning effort' })
        const button = screen.getByRole('button', { name: /^Model/ })
        expect(button.compareDocumentPosition(select)).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
        expect(select).toHaveValue('adaptive')
        await userEvent.selectOptions(select, 'high')
        expect(noop.onEffort).toHaveBeenCalledWith('high')
        expect(select).toHaveValue('adaptive')
    })
})

describe('ModelControl: the popover', () => {
    it('lists Profiles first and sets the chosen one', async () => {
        const onProfile = vi.fn()
        render(<ModelControl session={session(model, profile)} {...noop} onProfile={onProfile} />)
        await userEvent.click(screen.getByRole('button', { name: /^Model/ }))
        const groups = (await screen.findAllByRole('group')).map(g => g.getAttribute('aria-label'))
        expect(groups).toEqual(['Profiles', 'Models'])
        await userEvent.click(screen.getByRole('option', { name: /fast/ }))
        expect(onProfile).toHaveBeenCalledWith('fast')
    })

    it('has no Profiles section without the profile option', async () => {
        render(<ModelControl session={session(model)} {...noop} />)
        await userEvent.click(screen.getByRole('button', { name: /^Model/ }))
        await screen.findByRole('listbox')
        expect(screen.queryByRole('group', { name: 'Profiles' })).toBeNull()
    })

    it('shows context, reasoning and price badges from the engine facts', async () => {
        render(<ModelControl session={session(model)} {...noop} />)
        await userEvent.click(screen.getByRole('button', { name: /^Model/ }))
        const row = await screen.findByRole('option', { name: /gpt-4o-mini/ })
        expect(row).toHaveTextContent('128k context')
        expect(row).toHaveTextContent('Reasoning')
        expect(row).toHaveTextContent('$0.15 in / $0.6 out per million tokens')
    })

    it('can be reached and used from the keyboard', async () => {
        const onModel = vi.fn()
        render(<ModelControl session={session(model)} {...noop} onModel={onModel} />)
        await userEvent.tab()
        expect(screen.getByRole('button', { name: /^Model/ })).toHaveFocus()
        await userEvent.keyboard('{Enter}')
        await userEvent.keyboard('{ArrowDown}{Enter}')
        expect(onModel).toHaveBeenCalledWith('openai/gpt-4o-mini')
    })
})
