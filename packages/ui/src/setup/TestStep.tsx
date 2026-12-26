import { useEffect, useState } from 'react'
import type { SetupCheck, SetupProbe } from '@saya/acp-client'
import { useLoad } from '../panel/useLoad'
import { CheckResult } from '../providers/CheckResult'
import { SettingsPage, StepFooter } from '../settings/kit'
import { providerName } from '../utils/provider-name'
import { setupError } from './errors'
import type { SetupApi } from './types'

type Props = {
    api: SetupApi
    /** What the person knows the service as, when it was just set up. */
    name?: string | undefined
    onDone(): void
    onChange?(failed: SetupCheck): void
}

/** One minimal request to the configured provider; a failure is said in words. */
export function TestStep({ api, name, onDone, onChange }: Props) {
    const [round, setRound] = useState(0)
    const [result, setResult] = useState<SetupProbe>()
    useEffect(() => {
        let live = true
        api.probe().then(
            r => live && setResult(r),
            (e: unknown) => live && setResult({ ok: false, message: setupError(e) })
        )
        return () => {
            live = false
        }
    }, [api, round])
    const failed = result && !result.ok ? result : undefined
    // Asked only to name the provider in a failure.
    const status = useLoad(
        () => (failed && !name ? api.status() : Promise.resolve(undefined)),
        `status-${failed !== undefined}`
    )
    const provider = status.state === 'ready' ? status.data?.provider : undefined
    return (
        <SettingsPage
            title={
                failed
                    ? 'The connection did not work'
                    : result
                      ? 'SAYA is ready'
                      : 'Test the connection'
            }
            takesFocus
            footer={
                result && (
                    <StepFooter
                        onBack={
                            failed && onChange
                                ? () => onChange({ ...failed, code: failed.code ?? 'other' })
                                : undefined
                        }
                    >
                        {failed ? (
                            <>
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="ghost"
                                    onClick={onDone}
                                >
                                    Continue anyway
                                </button>
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="primary"
                                    onClick={() => {
                                        setResult(undefined)
                                        setRound(n => n + 1)
                                    }}
                                >
                                    Try again
                                </button>
                            </>
                        ) : (
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="primary"
                                onClick={onDone}
                            >
                                Start a chat
                            </button>
                        )}
                    </StepFooter>
                )
            }
        >
            {!result && <p role="status">Testing the connection…</p>}
            {result && (
                <CheckResult
                    result={result}
                    name={name ?? (provider ? providerName(provider) : 'the provider')}
                />
            )}
        </SettingsPage>
    )
}
