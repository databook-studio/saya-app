import { AlertCircle, Info, X } from 'lucide-react'
import { useContext } from 'react'
import { IconButton } from '../primitives'
import { ReportButton } from '../report/context'
import type { SpendingStop } from '@saya/acp-client'
import { needsProviderSettings, type TurnReason } from '../state/turn-error'
import { ProviderSettingsContext, SpendingSettingsContext } from './provider-settings'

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
    /** A spending limit paused the turn: it goes on once the person has raised it. */
    limit?: SpendingStop | 'unknown' | undefined
}

/** The engine's end-of-turn state (stopped, cancelled, failed) as a card the user can dismiss. */
export function NoticeCard(props: Props) {
    const { level, text, onDismiss, onRetry, onContinue, reason, limit } = props
    const openSettings = useContext(ProviderSettingsContext)
    const openSpending = useContext(SpendingSettingsContext)
    // Without the page to raise it on, going on would only stop again.
    const resumes = limit === undefined || openSpending !== undefined
    const raise = limit && onContinue && openSpending
    const error = level === 'error'
    const Icon = error ? AlertCircle : Info
    return (
        <div className="saya-card" data-level={level} role={error ? 'alert' : undefined}>
            <p className="saya-card-body">
                <Icon size={16} aria-hidden="true" />
                <span>{text}</span>
            </p>
            {raise && (
                <button
                    type="button"
                    className="saya-btn"
                    onClick={() => raise(limit === 'unknown' ? undefined : { limit: limit.limit })}
                >
                    Raise the limit
                </button>
            )}
            {onContinue && resumes && (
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
