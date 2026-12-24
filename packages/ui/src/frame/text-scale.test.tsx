import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { xtermOptions } from '../panel/xterm-theme'
import { Resizer } from './Resizer'
import { useLayout } from './useLayout'

describe('text scale in the frame', () => {
    it('counts the window width in scaled units when folding the side panes', () => {
        const root = document.createElement('div')
        Object.defineProperty(root, 'clientWidth', { value: 1100 })
        function Probe({ scale }: { scale: number }) {
            const [layout] = useLayout(root, { panelOpen: false }, scale)
            return <p>{layout.sidebarOpen ? 'open' : 'closed'}</p>
        }
        const { rerender } = render(<Probe scale={1} />)
        expect(screen.getByText('open')).toBeInTheDocument()
        rerender(<Probe scale={1.6} />)
        expect(screen.getByText('closed')).toBeInTheDocument()
    })

    it('turns a drag in screen pixels into the unscaled width', () => {
        const change = vi.fn()
        render(
            <Resizer
                label="Resize sidebar"
                edge="end"
                value={260}
                min={200}
                max={420}
                scale={1.6}
                onChange={change}
            />
        )
        const handle = screen.getByRole('separator')
        // jsdom drops the position from pointer events; a mouse event of the same name keeps it.
        fireEvent(handle, new MouseEvent('pointerdown', { clientX: 100, bubbles: true }))
        fireEvent(handle, new MouseEvent('pointermove', { clientX: 180, bubbles: true }))
        expect(change).toHaveBeenLastCalledWith(310)
    })

    it('sizes the terminal text with it', () => {
        expect(xtermOptions().fontSize).toBe(13)
        expect(xtermOptions(1.6).fontSize).toBe(21)
    })
})
