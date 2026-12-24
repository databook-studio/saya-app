import { ChevronRight } from 'lucide-react'
import { formatDuration } from './rows'

type Props = {
    text: string
    /** How long the model thought, once it moved on. Absent while it is still thinking. */
    ms: number | undefined
}

/** The model's reasoning, folded away by default. Shown as text, never as markup. */
export function ThoughtBlock({ text, ms }: Props) {
    return (
        <details className="saya-row saya-thought">
            <summary>
                <ChevronRight size={12} aria-hidden="true" className="saya-thought-chevron" />
                <span>Thinking</span>
                {ms !== undefined && (
                    <span className="saya-thought-time">{formatDuration(ms)}</span>
                )}
            </summary>
            <p className="saya-thought-text">{text}</p>
        </details>
    )
}
