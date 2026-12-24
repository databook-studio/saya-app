import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { BypassBanner } from './BypassBanner'

describe('BypassBanner', () => {
    it('says what bypass means and offers a way back to Ask', async () => {
        const onAsk = vi.fn()
        render(<BypassBanner onAsk={onAsk} />)
        expect(screen.getByRole('status')).toHaveTextContent(
            'Bypass permissions is on: Saya will not ask before editing files or running commands.'
        )
        await userEvent.click(screen.getByRole('button', { name: 'Switch to Ask' }))
        expect(onAsk).toHaveBeenCalledOnce()
    })
})
