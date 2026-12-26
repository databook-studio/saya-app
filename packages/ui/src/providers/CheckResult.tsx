import type { CheckCode, SetupCheck } from '@saya/acp-client'
import type { ReactNode } from 'react'
import { useReveal } from '../primitives/FormError'
import { explain } from './explain'

type Props = {
    /** A v1 engine gives no code. */
    result: { ok: boolean; message: string; code?: CheckCode | undefined } | SetupCheck
    /** How the provider is named. */
    name: string
    /** A key saved a moment ago was rejected: offer to take it back. */
    onRemoveKey?: (() => void) | undefined
}

/** A failed check: brought into view, at the address field when that is what failed. */
function Problem({ code, children }: { code: CheckCode | undefined; children: ReactNode }) {
    const address = code === 'endpoint' || code === 'network'
    const { ref, id } = useReveal<HTMLDivElement>(address ? 'saya-setup-url' : undefined)
    return (
        <div ref={ref} id={id} className="saya-banner saya-problem" role="alert" data-level="error">
            {children}
        </div>
    )
}

/** The answer of a check: what a failure means and what to do. Nothing here is a key. */
export function CheckResult({ result, name, onRemoveKey }: Props) {
    if (result.ok)
        return (
            <p className="saya-help" role="status">
                {`${name.charAt(0).toUpperCase()}${name.slice(1)} answered.`}
            </p>
        )
    const said = explain(result, name)
    return (
        <Problem code={result.code} key={result.message}>
            <p className="saya-problem-title">{said.title}</p>
            <p>{said.advice}</p>
            {said.detail && <p>{said.detail}</p>}
            {said.status && <p className="saya-problem-code">{`Error ${said.status}`}</p>}
            {onRemoveKey && (
                <button type="button" className="saya-btn" onClick={onRemoveKey}>
                    Remove the key you just saved
                </button>
            )}
        </Problem>
    )
}
