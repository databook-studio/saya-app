import { TriangleAlert } from 'lucide-react'

type Props = { onAsk: () => void }

/** Above the composer for as long as the chat is in bypass: what it means, and the way back. */
export function BypassBanner({ onAsk }: Props) {
    return (
        <div className="saya-banner saya-bypass-banner" role="status" data-level="warning">
            <TriangleAlert size={14} aria-hidden="true" />
            <span>
                Bypass permissions is on: SAYA will not ask before editing files or running
                commands.
            </span>
            <button type="button" className="saya-btn" onClick={onAsk}>
                Switch to Ask
            </button>
        </div>
    )
}
