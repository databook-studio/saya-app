import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReviewPanel } from './ReviewPanel'

const REVIEW = { files: [{ path: 'a.ts', added: 1, removed: 0 }], diff: '', truncated: false }

describe('ReviewPanel: waiting', () => {
    it('stops the review request when the panel is closed before it answers', async () => {
        let seen: AbortSignal | undefined
        const review = vi.fn((signal: AbortSignal) => {
            seen = signal
            return new Promise<typeof REVIEW>(() => undefined)
        })
        const { unmount } = render(
            <ReviewPanel name="backend" review={review} apply={vi.fn()} onClose={vi.fn()} />
        )
        expect(seen?.aborted).toBe(false)
        unmount()
        expect(seen?.aborted).toBe(true)
    })

    it('keeps Close and Apply from firing twice while the approval is awaited', async () => {
        const apply = vi.fn(
            () => new Promise<{ applied: boolean; files: string[] }>(() => undefined)
        )
        const onClose = vi.fn()
        render(
            <ReviewPanel
                name="backend"
                review={() => Promise.resolve(REVIEW)}
                apply={apply}
                onClose={onClose}
            />
        )
        const button = await screen.findByRole('button', { name: 'Apply changes from backend' })
        await vi.waitFor(() => expect(button).toBeEnabled())
        await userEvent.click(button)
        expect(await screen.findByText('Waiting for your approval…')).toBeInTheDocument()
        await userEvent.click(button)
        expect(apply).toHaveBeenCalledTimes(1)
        expect(screen.getByRole('button', { name: 'Close review of backend' })).toBeDisabled()
    })
})
