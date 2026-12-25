import { AlertCircle, Info, X } from 'lucide-react'
import { useContext } from 'react'
import { IconButton } from '../primitives'
import { ReportButton } from '../report/context'
import { needsProviderSettings, type TurnReason } from '../state/turn-error'
import { ProviderSettingsContext } from './provider-settings'

type Props = {
    level: 'info' | 'error'
    text: string
    onDismiss: () => void
    /** On a failed turn's card: send the message again. */
    onRetry?: () => void
    /** On a paused turn that is the last thing in the chat. */
    onContinue?: () => void
    /** Why the turn failed; some reasons also need the provider settings. */
    reason?: TurnReason | undefined
}

/** The engine's end-of-turn state (stopped, cancelled, failed) as a card the user can dismiss. */
export function NoticeCard({ level, text, onDismiss, onRetry, onContinue, reason }: Props) {
    const openSettings = useContext(ProviderSettingsContext)
    const error = level === 'error'
    const Icon = error ? AlertCircle : Info
    return (
        <div className="saya-card" data-level={level} role={error ? 'alert' : undefined}>
            <p className="saya-card-body">
                <Icon size={16} aria-hidden="true" />
                <span>{text}</span>
            </p>
            {onContinue && (
                <button type="button" className="saya-btn" onClick={onContinue}>
                    Continue
                </button>
            )}
            {onRetry && (
                <button type="button" className="saya-btn" onClick={onRetry}>
                    Try again
                </button>
            )}
            {onRetry && openSettings && needsProviderSettings(reason) && (
                <button type="button" className="saya-btn" onClick={openSettings}>
                    Open provider settings
                </button>
            )}
            {error && <ReportButton />}
            <IconButton
                label="Dismiss"
                icon={X}
                size={14}
                className="saya-card-close"
                onClick={onDismiss}
            />
        </div>
    )
}
