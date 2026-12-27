import { ArrowLeft } from 'lucide-react'
import type { ReactNode } from 'react'

type Props = {
    /** Absent: there is nowhere to go back to. */
    onBack?: (() => void) | undefined
    /** What goes on the right; the last one is the primary. */
    children?: ReactNode
    /** Something else on the left, where there is no Back. */
    start?: ReactNode
}

/** The foot of a step: Back on the left, what comes next on the right. */
export function StepFooter({ onBack, start, children }: Props) {
    return (
        <div className="saya-step-foot">
            {start}
            {onBack && (
                <button type="button" className="saya-btn" data-variant="ghost" onClick={onBack}>
                    <ArrowLeft size={16} aria-hidden="true" />
                    Back
                </button>
            )}
            <span className="saya-step-next">{children}</span>
        </div>
    )
}
