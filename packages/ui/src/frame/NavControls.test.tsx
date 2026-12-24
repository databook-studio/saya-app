import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { NavControls } from './NavControls'
import type { SessionHistory } from './useSessionHistory'

const history = (over: Partial<SessionHistory> = {}): SessionHistory => ({
    canBack: false,
    canForward: false,
    backTitle: undefined,
    forwardTitle: undefined,
    back: vi.fn(),
    forward: vi.fn(),
    ...over,
})

const mount = (h: SessionHistory) =>
    render(<NavControls sidebarOpen onToggleSidebar={vi.fn()} history={h} />)

describe('the back and forward arrows', () => {
    it('name the chat they go to in their tooltip, and go there', async () => {
        const h = history({ canBack: true, backTitle: 'Chat a' })
        mount(h)
        const back = screen.getByRole('button', { name: 'Back' })
        expect(back).toHaveAttribute('title', 'Back. To “Chat a”')
        await userEvent.click(back)
        expect(h.back).toHaveBeenCalled()
    })

    it('say there is nowhere to go when unavailable', () => {
        mount(history())
        for (const [name, title] of [
            ['Back', 'Back. No earlier chat'],
            ['Forward', 'Forward. No later chat'],
        ] as const) {
            const arrow = screen.getByRole('button', { name })
            expect(arrow).toBeDisabled()
            expect(arrow).toHaveAttribute('title', title)
        }
    })
})
