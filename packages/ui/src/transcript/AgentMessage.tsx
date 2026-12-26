import { Markdown } from './Markdown'
import { MessageActions } from './MessageActions'

type Props = {
    text: string
    onOpenLink: (url: string) => void
    /** Resend the prompt before this reply. Set only on the last reply of an idle chat. */
    onRetry?: () => void
    /** A new chat from this turn. */
    onFork?: () => void
}

/** An assistant reply with Copy (its markdown source) and, on the last one, Retry. */
export function AgentMessage({ text, onOpenLink, onRetry, onFork }: Props) {
    return (
        <div className="saya-row saya-row-agent">
            <span className="saya-sr-only">SAYA: </span>
            <Markdown text={text} onOpenLink={onOpenLink} />
            <MessageActions text={text} onRetry={onRetry} onFork={onFork} />
        </div>
    )
}
