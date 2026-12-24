import type { ButtonHTMLAttributes } from 'react'
import type { ContextFigures } from '../state/selectors'

const R = 7
const C = 2 * Math.PI * R

type Props = { figures: ContextFigures | undefined } & Omit<
    ButtonHTMLAttributes<HTMLButtonElement>,
    'aria-label' | 'title' | 'children'
>

/**
 * A small ring of the context window used. It is a button that anchors the environment and
 * context popover (extra props, such as the popover's own, are passed to it).
 */
export function ContextRing({ figures, ...rest }: Props) {
    const percent = figures?.percent
    return (
        <button
            type="button"
            className="saya-ring"
            data-level={percent !== undefined && percent >= 80 ? 'high' : 'normal'}
            aria-label={
                percent === undefined ? 'Context: not reported yet' : `Context: ${percent}% used`
            }
            title="Environment and context"
            {...rest}
        >
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
                <circle
                    cx="9"
                    cy="9"
                    r={R}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.25"
                    strokeWidth="2"
                />
                {percent !== undefined && (
                    <circle
                        cx="9"
                        cy="9"
                        r={R}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeDasharray={`${(C * percent) / 100} ${C}`}
                        transform="rotate(-90 9 9)"
                    />
                )}
            </svg>
        </button>
    )
}
