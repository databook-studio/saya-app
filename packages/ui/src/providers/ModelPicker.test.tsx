import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { CATALOGUE } from '../../test/providers-fakes'
import { factLine } from './model'
import { ModelPicker } from './ModelPicker'

const provider = CATALOGUE.find(p => p.id === 'openai')!
const list = (ids: string[]) => ({
    state: 'ready' as const,
    data: { models: ids.map(id => ({ id, source: 'live' as const })), live: true },
    refresh: vi.fn(),
})

const mount = (model: string, ids = ['gpt-x', 'gpt-y']) =>
    render(<ModelPicker provider={provider} model={model} onModel={vi.fn()} models={list(ids)} />)

describe('a model in the list', () => {
    it('says only the known facts, in one line', () => {
        expect(
            factLine({
                id: 'm',
                source: 'live',
                contextWindow: 400_000,
                images: true,
                tools: true,
                price: { input: 1.25, output: 10 },
            })
        ).toBe('400k context, reads images, $1.25 in / $10 out per million tokens')
        expect(factLine({ id: 'm', source: 'live' })).toBe('')
    })

    it('is shown as chosen, with the field for another one put away', async () => {
        mount('gpt-y')
        expect(screen.getByRole('button', { name: /gpt-y/ })).toHaveAttribute(
            'aria-pressed',
            'true'
        )
        expect(screen.queryByLabelText('Model')).toBeNull()
        await userEvent.click(
            screen.getByRole('button', { name: 'Use a model that is not listed' })
        )
        expect(screen.getByLabelText('Model')).toHaveValue('gpt-y')
    })

    it('opens that field when the chosen model is not listed', () => {
        mount('my-own')
        expect(screen.getByLabelText('Model')).toHaveValue('my-own')
    })

    it('keeps the chosen one in view however long the list is', () => {
        mount(
            'm79',
            Array.from({ length: 80 }, (_, i) => `m${i}`)
        )
        expect(screen.getByRole('button', { name: 'm79' })).toHaveAttribute('aria-pressed', 'true')
    })

    it('never takes the field away from someone typing in it', async () => {
        const at = (models: Parameters<typeof ModelPicker>[0]['models']) => (
            <ModelPicker provider={provider} model="" onModel={vi.fn()} models={models} />
        )
        const loading = { state: 'loading' as const, refresh: vi.fn() }
        const view = render(at(loading))
        const field = screen.getByLabelText('Model')
        // Focus is enough: the list may arrive before the first letter.
        await userEvent.click(field)
        view.rerender(at(list(['gpt-x'])))
        expect(screen.getByLabelText('Model')).toBe(field)
        expect(field).toHaveFocus()
    })
})
