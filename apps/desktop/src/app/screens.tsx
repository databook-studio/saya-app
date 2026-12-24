import type { EngineState } from './useEngine'

type Failed = Extract<EngineState, { status: 'failed' }>

const TITLES: Record<Failed['phase'], string> = {
    start: 'The engine could not start',
    initialize: 'The engine did not answer',
    incompatible: 'This engine version is not supported',
    ended: 'The engine stopped',
}

export function Starting() {
    return (
        <main className="screen">
            <h1>SAYA</h1>
            <p role="status">Starting the engine…</p>
        </main>
    )
}

export function Failure({ failure, onRestart }: { failure: Failed; onRestart: () => void }) {
    return (
        <main className="screen">
            <h1>{TITLES[failure.phase]}</h1>
            <p role="alert">{failure.message}</p>
            {failure.phase === 'incompatible' && (
                <p>
                    Update SAYA to a version that matches this engine
                    {failure.engineVersion ? ` (${failure.engineVersion})` : ''}.
                </p>
            )}
            {failure.stderr.length > 0 && (
                <details open>
                    <summary>Engine output</summary>
                    {/* It scrolls on its own, so the keyboard has to be able to focus it. */}
                    <pre className="mono" role="region" aria-label="Engine output" tabIndex={0}>
                        {failure.stderr.join('\n')}
                    </pre>
                </details>
            )}
            {failure.phase !== 'incompatible' && (
                <div className="row">
                    <button type="button" className="primary" onClick={onRestart}>
                        Restart the engine
                    </button>
                </div>
            )}
        </main>
    )
}
