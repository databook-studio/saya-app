import { AlertTriangle, Loader2 } from 'lucide-react'
import { ReportButton } from '../report/context'
import type { EngineState } from '../state/types'

type Props = {
    status: EngineState
    /** When given, offered for states a second attempt can fix. */
    onRetry?: () => void
}

const HEADING: Record<Exclude<EngineState['state'], 'starting' | 'ready'>, string> = {
    crashed: 'The engine stopped',
    incompatible: 'This engine is not compatible with the app',
    missing_key: 'A provider key is needed',
    error: 'The engine reported a problem',
}

/** Where the engine stands. A failure always carries the engine's own message, verbatim. */
export function EngineStatus({ status, onRetry }: Props) {
    if (status.state === 'ready') return null
    if (status.state === 'starting') {
        return (
            <div className="saya-engine" role="status" data-state="starting">
                <Loader2 size={16} aria-hidden="true" className="saya-spin" />
                Starting the engine
            </div>
        )
    }
    return (
        <div className="saya-engine" role="alert" data-state={status.state}>
            <AlertTriangle size={16} aria-hidden="true" />
            <div className="saya-engine-body">
                <p className="saya-engine-title">{HEADING[status.state]}</p>
                <p className="saya-engine-message">{status.message}</p>
                {status.state === 'incompatible' && (
                    <p className="saya-engine-message">
                        {`The engine speaks protocol ${status.engineProtocol}${
                            status.engineVersion ? ` (version ${status.engineVersion})` : ''
                        }; this app supports ${status.supported.min} to ${status.supported.max}. Update the app or the engine.`}
                    </p>
                )}
                {status.state === 'crashed' && (
                    <p className="saya-engine-message">
                        Restart the app to start the engine again.
                    </p>
                )}
                {status.state === 'missing_key' && (
                    <p className="saya-engine-message">
                        Set the provider key the way the engine&apos;s configuration describes, then
                        try again.
                    </p>
                )}
                {onRetry && (status.state === 'missing_key' || status.state === 'error') && (
                    <button type="button" className="saya-btn" onClick={onRetry}>
                        Try again
                    </button>
                )}
                <ReportButton />
            </div>
        </div>
    )
}
