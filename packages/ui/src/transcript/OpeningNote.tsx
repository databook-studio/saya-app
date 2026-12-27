import { Loader2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ReportButton } from '../report/context'

/** After this long, the likeliest cause is worth saying. */
const SLOW_MS = 10_000

/** A chat being opened or created: there is no client timeout, so it says what it waits for. */
export function OpeningNote() {
    const [slow, setSlow] = useState(false)
    useEffect(() => {
        const timer = setTimeout(() => setSlow(true), SLOW_MS)
        return () => clearTimeout(timer)
    }, [])
    return (
        <div role="status">
            <p className="saya-working">
                <Loader2 size={14} aria-hidden="true" className="saya-spin" />
                Opening chat…
            </p>
            {slow && (
                <p className="saya-empty">
                    Still waiting for the engine. Your computer may be asking for permission to read
                    your saved key.
                </p>
            )}
        </div>
    )
}

/** A chat that did not open stays in view with the engine's reason. */
export function OpenFailed({ reason, onRetry }: { reason: string; onRetry: () => void }) {
    return (
        <div className="saya-card" data-level="error" role="alert">
            <p className="saya-card-body">{reason}</p>
            <button type="button" className="saya-btn" onClick={onRetry}>
                Try again
            </button>
            <ReportButton />
        </div>
    )
}
