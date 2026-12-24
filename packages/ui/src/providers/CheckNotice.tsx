import { CheckResult } from './CheckResult'
import type { Candidate } from './useCandidate'

/** The answer to the last check, with the way out when a key just saved was refused. */
export function CheckNotice({ candidate: c }: { candidate: Candidate }) {
    const result = c.result
    if (!result) return null
    if ('error' in result)
        return (
            <p className="saya-banner" role="alert" data-level="error">
                {result.error}
            </p>
        )
    return (
        <CheckResult
            result={result}
            onRemoveKey={
                c.key.fresh && result.code === 'auth' ? () => void c.takeBack() : undefined
            }
        />
    )
}
