import { useEffect, useState } from 'react'
import type { EngineState } from '../state/types'
import type { EngineDiagnostics, EngineHost } from './host-types'
import { Group, SettingsPage, StatusText } from './kit'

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
        <SettingsPage title="Engine" description="The program that runs your chats.">
            <Group card={false}>
                <StatusText tone={ready ? 'ok' : engine.state === 'starting' ? 'neutral' : 'error'}>
                    {STATE_TEXT[engine.state]}
                </StatusText>
                <dl className="saya-facts">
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
                    {info && (
                        <>
                            <dt>Program</dt>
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
            </Group>
            {host && (
                <Group card={false}>
                    <div className="saya-actions">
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
                    </div>
                    <p className="saya-help">Restarting ends any reply in progress.</p>
                </Group>
            )}
            {facts.failed && <p className="saya-help">The engine output could not be read.</p>}
            {diagnostics && (
                <Group card={false}>
                    <h3 className="saya-heading">Engine output</h3>
                    <pre className="saya-diagnostics saya-mono" aria-label="Engine output">
                        {diagnostics.stderr.length > 0
                            ? diagnostics.stderr.join('\n')
                            : 'Nothing to show.'}
                    </pre>
                </Group>
            )}
        </SettingsPage>
    )
}
