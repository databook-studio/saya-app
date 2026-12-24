import type { CheckCode, SetupCheck } from '@saya/acp-client'

/** What to do next, per class of failure. The engine's own line follows it. */
export const NEXT_STEP: Record<Exclude<CheckCode, 'ok' | 'other'>, string> = {
    auth: 'The key was rejected — replace it.',
    model: 'That model was not found — pick another model.',
    network: 'Could not reach the provider — check the address and your connection.',
    rate_limit: 'The provider is limiting requests — wait a moment, then check again.',
    endpoint: 'The address did not answer like this provider — check the address.',
}

/** The classified answer of a check. A failure carries a next step; nothing here is a key. */
export function CheckResult({
    result,
    onRemoveKey,
}: {
    result: SetupCheck
    /** A key saved a moment ago was rejected: offer to take it back. */
    onRemoveKey?: (() => void) | undefined
}) {
    const next =
        result.code === 'ok' || result.code === 'other' ? undefined : NEXT_STEP[result.code]
    return (
        <div
            className={result.ok ? 'saya-field-hint' : 'saya-banner'}
            role={result.ok ? 'status' : 'alert'}
            data-level={result.ok ? undefined : 'error'}
        >
            {next && <p>{next}</p>}
            {result.message && <p>{result.message}</p>}
            {onRemoveKey && (
                <button type="button" className="saya-btn" onClick={onRemoveKey}>
                    Remove the key you just saved
                </button>
            )}
        </div>
    )
}
