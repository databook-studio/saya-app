import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ContextRing } from './ContextRing'

describe('ContextRing', () => {
    it('names the share used and opens the popover', async () => {
        const onClick = vi.fn()
        render(<ContextRing figures={{ percent: 35, used: 70, size: 200 }} onClick={onClick} />)
        await userEvent.click(screen.getByRole('button', { name: 'Context: 35% used' }))
        expect(onClick).toHaveBeenCalled()
    })

    it('does not guess when the engine has not reported usage, and flags a nearly full window', () => {
        const { rerender, container } = render(
            <ContextRing figures={undefined} onClick={vi.fn()} />
        )
        expect(
            screen.getByRole('button', { name: 'Context: not reported yet' })
        ).toBeInTheDocument()
        expect(container.querySelectorAll('circle')).toHaveLength(1)
        rerender(<ContextRing figures={{ percent: 91, used: 91, size: 100 }} onClick={vi.fn()} />)
        expect(container.querySelector('button')).toHaveAttribute('data-level', 'high')
        expect(container.querySelectorAll('circle')).toHaveLength(2)
    })
})
