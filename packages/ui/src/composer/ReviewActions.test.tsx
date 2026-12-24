import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReviewActions } from './ReviewActions'

function mount(props: Partial<Parameters<typeof ReviewActions>[0]> = {}) {
    const onReview = vi.fn()
    render(<ReviewActions busy={false} onReview={onReview} {...props} />)
    return { onReview }
}

describe('ReviewActions', () => {
    it('runs a review on a click', async () => {
        const { onReview } = mount()
        await userEvent.click(screen.getByRole('button', { name: 'Review' }))
        expect(onReview).toHaveBeenCalledTimes(1)
    })

    it('is off while a turn runs', () => {
        mount({ busy: true })
        expect(screen.getByRole('button', { name: 'Review' })).toBeDisabled()
    })

    it('is off with the engine sentence as its tooltip where no review can run', () => {
        mount({ blocked: 'Review needs a git repository.' })
        const button = screen.getByRole('button', { name: 'Review' })
        expect(button).toBeDisabled()
        expect(button).toHaveAttribute('title', 'Review needs a git repository.')
    })
})
