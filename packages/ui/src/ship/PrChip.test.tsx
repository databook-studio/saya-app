import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PrChip } from './PrChip'
import type { PrStatus } from './types'

const pr = (over: Partial<PrStatus> = {}): PrStatus => ({
    state: 'OPEN',
    url: 'https://github.com/o/r/pull/7',
    checks: 'passing',
    ...over,
})

describe('PrChip', () => {
    it('says the state and the checks in words', () => {
        render(<PrChip status={pr()} onOpen={vi.fn()} />)
        const chip = screen.getByRole('button', { name: /Pull request open, checks passing/ })
        expect(chip).toHaveTextContent('Open')
        expect(chip).toHaveTextContent('Checks passing')
    })

    it.each([
        [{ checks: 'failing' as const }, 'Checks failing'],
        [{ checks: 'pending' as const }, 'Checks running'],
    ])('names %j', (over, text) => {
        render(<PrChip status={pr(over)} onOpen={vi.fn()} />)
        expect(screen.getByRole('button')).toHaveTextContent(text)
    })

    it('says nothing of checks when there are none, and names a merged or closed pull request', () => {
        const { rerender } = render(<PrChip status={pr({ checks: 'none' })} onOpen={vi.fn()} />)
        expect(screen.getByRole('button')).not.toHaveTextContent(/checks/i)
        rerender(<PrChip status={pr({ state: 'MERGED', checks: 'none' })} onOpen={vi.fn()} />)
        expect(screen.getByRole('button', { name: /Pull request merged/ })).toHaveTextContent(
            'Merged'
        )
        rerender(<PrChip status={pr({ state: 'CLOSED', checks: 'none' })} onOpen={vi.fn()} />)
        expect(screen.getByRole('button', { name: /Pull request closed/ })).toHaveTextContent(
            'Closed'
        )
    })

    it('opens the pull request address on click', async () => {
        const onOpen = vi.fn()
        render(<PrChip status={pr()} onOpen={onOpen} />)
        await userEvent.click(screen.getByRole('button'))
        expect(onOpen).toHaveBeenCalledWith('https://github.com/o/r/pull/7')
    })

    it('is not there without a pull request', () => {
        const { container } = render(<PrChip status={null} onOpen={vi.fn()} />)
        expect(container).toBeEmptyDOMElement()
    })
})
