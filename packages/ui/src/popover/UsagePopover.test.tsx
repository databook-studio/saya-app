import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { UsageTotals } from '../state/totals'
import { UsagePopover } from './UsagePopover'

const show = (totals: UsageTotals) =>
    render(
        <UsagePopover open onOpenChange={() => undefined} totals={totals}>
            <button type="button">Usage</button>
        </UsagePopover>
    )

describe('UsagePopover', () => {
    it('sums input, output and turns, with the cost only when the provider sent one', () => {
        show({
            inputTokens: 2468,
            outputTokens: 112,
            turns: 2,
            cost: { amount: 0.0042, currency: 'USD' },
        })
        const box = screen.getByRole('dialog', { name: 'Session usage' })
        expect(box).toHaveTextContent('Input2.5k tokens')
        expect(box).toHaveTextContent('Output112 tokens')
        expect(box).toHaveTextContent('Cost$0.0042')
        expect(box).toHaveTextContent('2 turns')
    })

    it('leaves the cost out when none was reported, and names one turn in the singular', () => {
        show({ inputTokens: 10, outputTokens: 5, turns: 1 })
        const box = screen.getByRole('dialog', { name: 'Session usage' })
        expect(box).not.toHaveTextContent('Cost')
        expect(box).toHaveTextContent('1 turn')
        expect(box).not.toHaveTextContent('1 turns')
    })

    it('says so instead of a wrong total when costs came in different currencies', () => {
        show({ inputTokens: 10, outputTokens: 5, turns: 2, mixedCost: true })
        expect(screen.getByRole('dialog', { name: 'Session usage' })).toHaveTextContent(
            'Cost is reported in more than one currency.'
        )
    })
})
