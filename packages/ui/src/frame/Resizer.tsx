import { useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'

type Props = {
    label: string
    value: number
    min: number
    max: number
    /** Which edge of its pane the handle sits on; dragging toward the pane's inside shrinks it. */
    edge: 'start' | 'end'
    onChange: (value: number) => void
    /** The text size as a factor: the pane is drawn this much wider than `value`. */
    scale?: number
}

const STEP = 16

/** A vertical drag handle that is also a keyboard-operable separator. */
export function Resizer({ label, value, min, max, edge, onChange, scale = 1 }: Props) {
    const start = useRef<{ x: number; width: number } | null>(null)
    const [dragging, setDragging] = useState(false)
    // Dragging right widens a pane whose handle is on its end edge, and narrows one on its start.
    const sign = edge === 'end' ? 1 : -1

    const down = (event: PointerEvent<HTMLDivElement>) => {
        event.currentTarget.setPointerCapture?.(event.pointerId)
        start.current = { x: event.clientX, width: value }
        setDragging(true)
    }
    const move = (event: PointerEvent<HTMLDivElement>) => {
        if (start.current)
            onChange(start.current.width + (sign * (event.clientX - start.current.x)) / scale)
    }
    const up = () => {
        start.current = null
        setDragging(false)
    }
    const key = (event: KeyboardEvent<HTMLDivElement>) => {
        const grow = edge === 'end' ? 'ArrowRight' : 'ArrowLeft'
        const shrink = edge === 'end' ? 'ArrowLeft' : 'ArrowRight'
        const next =
            event.key === grow
                ? value + STEP
                : event.key === shrink
                  ? value - STEP
                  : event.key === 'Home'
                    ? min
                    : event.key === 'End'
                      ? max
                      : undefined
        if (next === undefined) return
        event.preventDefault()
        onChange(next)
    }

    return (
        // A focusable separator is an interactive widget (the WAI-ARIA window splitter).
        /* eslint-disable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
        <div
            role="separator"
            aria-orientation="vertical"
            aria-label={label}
            aria-valuemin={min}
            aria-valuemax={max}
            aria-valuenow={value}
            tabIndex={0}
            className="saya-resizer"
            data-edge={edge}
            data-dragging={dragging}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onKeyDown={key}
        />
        /* eslint-enable jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/no-noninteractive-tabindex */
    )
}
