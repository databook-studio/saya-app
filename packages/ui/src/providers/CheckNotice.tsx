import { CheckResult } from './CheckResult'
import { explain } from './explain'
import type { Candidate } from './useCandidate'

/** Whether the last check failed on the key, which puts the message beside the key field. */
export const keyProblem = (c: Candidate): boolean =>
    c.result !== undefined &&
    !('error' in c.result) &&
    !c.result.ok &&
    explain(c.result, c.provider.name).kind === 'key'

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
            name={c.provider.name}
            onRemoveKey={
                c.key.fresh && result.code === 'auth' ? () => void c.takeBack() : undefined
            }
        />
    )
}
