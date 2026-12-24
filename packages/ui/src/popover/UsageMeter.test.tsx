import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { UsageMeter } from './UsageMeter'

describe('UsageMeter', () => {
    it('shows nothing until the engine reports usage and a window', () => {
        expect(render(<UsageMeter usage={undefined} />).container).toBeEmptyDOMElement()
        expect(render(<UsageMeter usage={{ used: 5, size: 0 }} />).container).toBeEmptyDOMElement()
    })

    it('reports tokens against the window as a meter', () => {
        render(<UsageMeter usage={{ used: 18_400, size: 200_000 }} />)
        const meter = screen.getByRole('meter', { name: 'Context used' })
        expect(meter).toHaveAttribute('aria-valuenow', '18400')
        expect(meter).toHaveAttribute('aria-valuemax', '200000')
        expect(meter).toHaveAttribute('aria-valuetext', '18.4k of 200k tokens, 9 percent')
        expect(screen.getByText('9% used')).toBeInTheDocument()
        expect(screen.getByText('18.4k / 200k')).toBeInTheDocument()
    })

    it('flags a nearly full window and never exceeds 100 percent', () => {
        const { container } = render(<UsageMeter usage={{ used: 250, size: 200 }} />)
        expect(container.firstElementChild).toHaveAttribute('data-level', 'high')
        expect(screen.getByRole('meter')).toHaveAttribute('aria-valuenow', '200')
    })
})
