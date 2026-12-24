import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Resizer } from './Resizer'

// jsdom has no PointerEvent: a mouse event with the pointer event's name reaches React the same way.
const ptr = (el: HTMLElement, type: string, x: number) =>
    fireEvent(el, new MouseEvent(type, { bubbles: true, clientX: x }))

const setup = (edge: 'start' | 'end', onChange = vi.fn()) => {
    render(
        <Resizer label="Resize" edge={edge} value={300} min={200} max={400} onChange={onChange} />
    )
    return { onChange, bar: screen.getByRole('separator', { name: 'Resize' }) }
}

describe('Resizer', () => {
    it('is a focusable vertical separator that reports its range', () => {
        const { bar } = setup('end')
        expect(bar).toHaveAttribute('aria-orientation', 'vertical')
        expect(bar).toHaveAttribute('aria-valuenow', '300')
        expect(bar).toHaveAttribute('aria-valuemin', '200')
        expect(bar).toHaveAttribute('aria-valuemax', '400')
        bar.focus()
        expect(bar).toHaveFocus()
    })

    it('resizes from the keyboard: arrows step, Home and End jump to the limits', async () => {
        const { bar, onChange } = setup('end')
        bar.focus()
        await userEvent.keyboard('{ArrowRight}{ArrowLeft}{Home}{End}x')
        expect(onChange.mock.calls.map(c => c[0])).toEqual([316, 284, 200, 400])
    })

    it('grows toward the other side for a handle on the start edge', async () => {
        const { bar, onChange } = setup('start')
        bar.focus()
        await userEvent.keyboard('{ArrowLeft}{ArrowRight}')
        expect(onChange.mock.calls.map(c => c[0])).toEqual([316, 284])
    })

    it('resizes by dragging, in the direction of the edge', () => {
        const { bar, onChange } = setup('end')
        ptr(bar, 'pointerdown', 100)
        expect(bar).toHaveAttribute('data-dragging', 'true')
        ptr(bar, 'pointermove', 130)
        ptr(bar, 'pointerup', 0)
        ptr(bar, 'pointermove', 500)
        expect(onChange).toHaveBeenCalledTimes(1)
        expect(onChange).toHaveBeenCalledWith(330)
        expect(bar).toHaveAttribute('data-dragging', 'false')
    })

    it('drags the opposite way for the start edge', () => {
        const { bar, onChange } = setup('start')
        ptr(bar, 'pointerdown', 100)
        ptr(bar, 'pointermove', 70)
        expect(onChange).toHaveBeenCalledWith(330)
    })
})
