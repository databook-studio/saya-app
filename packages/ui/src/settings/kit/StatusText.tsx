import { CircleAlert, CircleCheck, CircleDashed, CircleX } from 'lucide-react'
import type { ReactNode } from 'react'

export type Tone = 'ok' | 'warning' | 'error' | 'neutral'

const ICONS = { ok: CircleCheck, warning: CircleAlert, error: CircleX, neutral: CircleDashed }

/** A state in words with an icon, so colour is never the only sign. */
export function StatusText({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
    const Icon = ICONS[tone]
    return (
        <span className="saya-state-words" data-tone={tone}>
            <Icon size={14} aria-hidden="true" />
            <span>{children}</span>
        </span>
    )
}
