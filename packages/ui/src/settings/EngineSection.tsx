import { useEffect, useState } from 'react'
import type { EngineState } from '../state/types'
import type { EngineDiagnostics, EngineHost } from './host-types'

type Props = {
    engine: EngineState
    host: EngineHost | undefined
    onRestarted: () => void
}

type Facts = {
    info: { path: string; args: string[] } | undefined
    diagnostics: EngineDiagnostics | undefined
    failed: boolean
}

const STATE_TEXT: Record<EngineState['state'], string> = {
    starting: 'Starting',
    ready: 'Running',
    crashed: 'Stopped',
    incompatible: 'Not compatible with this app',
    missing_key: 'Needs a provider key',
    error: 'Reported a problem',
}

/** What the engine reported about itself and what the shell started. Read-only except Restart. */
export function EngineSection({ engine, host, onRestarted }: Props) {
    const [facts, setFacts] = useState<Facts>({
        info: undefined,
        diagnostics: undefined,
        failed: false,
    })
    const [round, setRound] = useState(0)
    useEffect(() => {
        if (!host) return
        let live = true
        Promise.all([host.info(), host.diagnostics()]).then(
            ([info, diagnostics]) => live && setFacts({ info, diagnostics, failed: false }),
            () => live && setFacts({ info: undefined, diagnostics: undefined, failed: true })
        )
        return () => {
            live = false
        }
    }, [host, round])
    const ready = engine.state === 'ready'
    const { info, diagnostics } = facts
    const exit = diagnostics?.lastExit
    return (
        <>
            <dl className="saya-approval-facts">
                <dt>Engine</dt>
                <dd>{ready ? engine.name : 'Saya'}</dd>
                {ready && engine.version && (
                    <>
                        <dt>Version</dt>
                        <dd>{engine.version}</dd>
                    </>
                )}
                {ready && engine.protocol !== undefined && (
                    <>
                        <dt>Protocol</dt>
                        <dd>{engine.protocol}</dd>
                    </>
                )}
                <dt>State</dt>
                <dd>{STATE_TEXT[engine.state]}</dd>
                {info && (
                    <>
                        <dt>Binary</dt>
                        <dd className="saya-mono">{info.path}</dd>
                        <dt>Started with</dt>
                        <dd className="saya-mono">{info.args.join(' ')}</dd>
                    </>
                )}
                {exit && (
                    <>
                        <dt>Last exit</dt>
                        <dd>
                            {[
                                exit.code !== null && `code ${exit.code}`,
                                exit.signal !== null && `signal ${exit.signal}`,
                                exit.reason,
                            ]
                                .filter(Boolean)
                                .join(', ') || 'no details'}
                        </dd>
                    </>
                )}
            </dl>
            {host && (
                <div className="saya-field-actions">
                    <button
                        type="button"
                        className="saya-btn"
                        onClick={() => {
                            host.restart()
                            onRestarted()
                        }}
                    >
                        Restart engine
                    </button>
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="ghost"
                        onClick={() => setRound(n => n + 1)}
                    >
                        Refresh output
                    </button>
                    <p className="saya-field-hint">Restarting ends any reply in progress.</p>
                </div>
            )}
            {facts.failed && (
                <p className="saya-field-hint">The engine output could not be read.</p>
            )}
            {diagnostics && (
                <>
                    <h3 className="saya-shortcuts-heading">Engine output</h3>
                    <pre className="saya-diagnostics saya-mono" aria-label="Engine output">
                        {diagnostics.stderr.length > 0
                            ? diagnostics.stderr.join('\n')
                            : 'Nothing to show.'}
                    </pre>
                </>
            )}
        </>
    )
}
