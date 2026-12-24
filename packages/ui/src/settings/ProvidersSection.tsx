import { useState } from 'react'
import type { KeySource, SetupProbe } from '@saya/acp-client'
import { useLoad } from '../panel/useLoad'
import { Advanced } from '../providers/Advanced'
import { CheckResult } from '../providers/CheckResult'
import { ProvidersFlow } from '../providers/ProvidersFlow'
import { providerName } from '../utils/provider-name'
import { setupError } from '../setup/errors'
import type { ProfileDraft } from '../providers/types'
import { isPhased, isV2 } from '../setup/types'
import type { ProvidersPage } from './host-types'

const KEY_TEXT: Record<KeySource, string> = {
    env: 'An environment variable',
    keyring: 'Your system key store',
    file: 'A file',
    none: 'None found',
}

type Props = {
    page: ProvidersPage
    /** The provider page's "Save as profile…": opens Settings > Models with the draft. */
    onSaveAsProfile?: ((draft: ProfileDraft) => void) | undefined
}

/** What the engine uses now, a test of it, and the gallery to choose or add another provider. */
export function ProvidersSection({ page, onSaveAsProfile }: Props) {
    const { api, keys, hosts, restart } = page
    const status = useLoad(() => api.status(), 'status')
    const [testing, setTesting] = useState<SetupProbe | 'running'>()
    const data = status.state === 'ready' ? status.data : undefined
    const test = async () => {
        setTesting('running')
        try {
            setTesting(await api.probe())
        } catch (e) {
            setTesting({ ok: false, message: setupError(e) })
        }
    }
    return (
        <>
            {status.state === 'loading' && <p className="saya-empty">Loading…</p>}
            {status.state === 'error' && (
                <p className="saya-banner" role="alert" data-level="error">
                    {status.message}
                </p>
            )}
            {data && (
                <dl className="saya-approval-facts">
                    <dt>Provider</dt>
                    <dd>{data.provider ? providerName(data.provider) : 'Not set'}</dd>
                    <dt>Model</dt>
                    <dd>{data.model ?? 'Not set'}</dd>
                    {data.endpointHost && (
                        <>
                            <dt>Endpoint</dt>
                            <dd>{data.endpointHost}</dd>
                        </>
                    )}
                    <dt>Key</dt>
                    <dd>{KEY_TEXT[data.keySource]}</dd>
                </dl>
            )}
            {data && data.problems.length > 0 && (
                <ul className="saya-setup-problems" aria-label="What needs fixing">
                    {data.problems.map(p => (
                        <li key={p}>{p}</li>
                    ))}
                </ul>
            )}
            <div className="saya-field-actions">
                <button
                    type="button"
                    className="saya-btn"
                    disabled={testing === 'running'}
                    onClick={() => void test()}
                >
                    Test connection
                </button>
            </div>
            {testing === 'running' && <p role="status">Testing the connection…</p>}
            {testing && testing !== 'running' && testing.code && (
                <CheckResult result={{ ...testing, code: testing.code }} />
            )}
            {testing && testing !== 'running' && !testing.code && (
                <p className="saya-field-hint" role={testing.ok ? 'status' : 'alert'}>
                    {testing.message}
                </p>
            )}
            {isV2(api) && <Advanced api={api} onSaved={restart} />}
            <ProvidersFlow
                api={api}
                keys={keys}
                hosts={hosts}
                onSaved={restart}
                onSaveAsProfile={isPhased(api) ? onSaveAsProfile : undefined}
            />
        </>
    )
}
