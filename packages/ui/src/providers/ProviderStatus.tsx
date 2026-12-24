import { useState } from 'react'
import type { SetupProbe } from '@saya/acp-client'
import { setupError } from '../setup/errors'
import { Group, StatusText, type Tone } from '../settings/kit'
import { CheckResult } from './CheckResult'
import type { Candidate } from './useCandidate'

export type Outcome = 'working' | 'failed'

type Props = {
    candidate: Candidate
    /** This is the provider the engine uses. */
    active: boolean
    host?: string | undefined
    /** The engine has a key for the provider in use, from wherever it reads it. */
    engineHasKey?: boolean | undefined
    onTested?: ((outcome: Outcome) => void) | undefined
}

function words(
    c: Candidate,
    active: boolean,
    tested: Outcome | undefined,
    engineHasKey: boolean
): [Tone, string] {
    if (tested === 'working') return ['ok', 'Working']
    if (tested === 'failed') return ['error', 'Not working']
    if (!c.key.optional && !c.key.stored && !c.key.env && !(active && engineHasKey))
        return ['warning', 'Key missing']
    return ['neutral', active ? 'In use, not tested' : 'Not tested']
}

/**
 * How the provider stands, and a test of it. An engine that can check a candidate tests what is on
 * the page. The provider in use is tested as saved where the page cannot describe it (an older
 * engine, or a key the app cannot name).
 */
export function ProviderStatus({ candidate: c, active, host, engineHasKey, onTested }: Props) {
    const [probe, setProbe] = useState<SetupProbe | 'running'>()
    const asSaved = !c.canCheck || (active && !c.ready)
    const run = async () => {
        if (!asSaved) {
            const answer = await c.check()
            if (answer) onTested?.(!('error' in answer) && answer.ok ? 'working' : 'failed')
            return
        }
        setProbe('running')
        try {
            const answer = await c.api.probe()
            setProbe(answer)
            onTested?.(answer.ok ? 'working' : 'failed')
        } catch (e) {
            setProbe({ ok: false, message: setupError(e) })
            onTested?.('failed')
        }
    }
    const answered = probe && probe !== 'running' ? probe : c.result
    const tested: Outcome | undefined = !answered
        ? undefined
        : 'ok' in answered && answered.ok
          ? 'working'
          : 'failed'
    const [tone, text] = words(c, active, tested, engineHasKey === true)
    return (
        <Group title="Status" card={false}>
            <div className="saya-actions">
                <StatusText tone={tone}>{text}</StatusText>
                {(c.canCheck || active) && (
                    <button
                        type="button"
                        className="saya-btn"
                        disabled={asSaved ? !active || probe === 'running' : !c.ready}
                        onClick={() => void run()}
                    >
                        Test
                    </button>
                )}
            </div>
            {host && <p className="saya-help">{`Answers come from ${host}.`}</p>}
            {probe === 'running' && <p role="status">Testing the connection…</p>}
            {probe && probe !== 'running' && probe.code && (
                <CheckResult result={{ ...probe, code: probe.code }} />
            )}
            {probe && probe !== 'running' && !probe.code && (
                <p className="saya-help" role={probe.ok ? 'status' : 'alert'}>
                    {probe.message}
                </p>
            )}
        </Group>
    )
}
