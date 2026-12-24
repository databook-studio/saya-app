import { useEffect, useState } from 'react'
import type { SetupProbe } from '@saya/acp-client'
import { CommandsNote } from '../settings/CommandsNote'
import { SettingsPage } from '../settings/kit'
import { setupError } from './errors'
import type { SetupApi } from './types'

type Props = { api: SetupApi; onDone(): void; onChange?(): void }

/** One minimal request to the configured provider; its answer is shown as the engine worded it. */
export function TestStep({ api, onDone, onChange }: Props) {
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
    return (
        <SettingsPage
            title="Test the connection"
            footer={
                result && (
                    <div className="saya-actions">
                        {result.ok && (
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="primary"
                                onClick={onDone}
                            >
                                Start a chat
                            </button>
                        )}
                        {!result.ok && (
                            <>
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
                                {onChange && (
                                    <button type="button" className="saya-btn" onClick={onChange}>
                                        Change settings
                                    </button>
                                )}
                                <button
                                    type="button"
                                    className="saya-btn"
                                    data-variant="ghost"
                                    onClick={onDone}
                                >
                                    Continue anyway
                                </button>
                            </>
                        )}
                    </div>
                )
            }
        >
            {!result && <p role="status">Testing the connection…</p>}
            {result && (
                <p
                    className={result.ok ? 'saya-help' : 'saya-banner'}
                    role={result.ok ? 'status' : 'alert'}
                    data-level={result.ok ? undefined : 'error'}
                >
                    {result.message}
                </p>
            )}
            <CommandsNote />
        </SettingsPage>
    )
}
