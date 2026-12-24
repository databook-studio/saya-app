import { useEffect, useState } from 'react'
import type { LocalRuntime } from '@saya/acp-client'
import { useLoad } from '../panel/useLoad'
import { Disclosure } from '../settings/kit'
import { loopbackBaseUrl } from '../setup/key-name'
import type { SetupApiV2 } from '../setup/types'
import { MAX_HOSTS, type LocalHosts } from './types'

export type LocalRuntimesProps = {
    api: SetupApiV2
    hosts?: LocalHosts
    /** What is typed in the gallery search box. */
    query: string
    onSelect(runtime: LocalRuntime): void
    /** Which runtimes answered, so they are not offered a second time. */
    onFound?: ((ids: string[]) => void) | undefined
}

const plural = (n: number) => `${n} ${n === 1 ? 'model' : 'models'}`

function clock(iso: string | undefined): string {
    const at = iso ? new Date(iso) : new Date()
    return Number.isNaN(at.getTime())
        ? 'just now'
        : at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

function AddHost({ hosts }: { hosts: LocalHosts }) {
    const [text, setText] = useState('')
    const [refused, setRefused] = useState(false)
    const full = hosts.list.length >= MAX_HOSTS
    const add = () => {
        const host = text.trim()
        if (!loopbackBaseUrl(host)) return setRefused(true)
        setRefused(false)
        setText('')
        if (!hosts.list.includes(host)) hosts.set([...hosts.list, host])
    }
    return (
        <div className="saya-setup-field">
            <label htmlFor="saya-local-host">Add a host</label>
            <div className="saya-setup-key">
                <input
                    id="saya-local-host"
                    className="saya-input"
                    value={text}
                    disabled={full}
                    spellCheck={false}
                    placeholder="http://localhost:1234"
                    onChange={event => setText(event.target.value)}
                />
                <button
                    type="button"
                    className="saya-btn"
                    disabled={full || text.trim() === ''}
                    onClick={add}
                >
                    Add host
                </button>
            </div>
            {refused && (
                <p className="saya-help" role="alert">
                    Use an http address on this computer (localhost, 127.0.0.1 or [::1]). To reach
                    another computer, choose OpenAI-compatible endpoint.
                </p>
            )}
            {full && <p className="saya-help">SAYA looks on up to {MAX_HOSTS} hosts.</p>}
            {hosts.list.length > 0 && (
                <ul className="saya-provider-hosts">
                    {hosts.list.map(host => (
                        <li key={host}>
                            <span className="saya-mono">{host}</span>
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="ghost"
                                aria-label={`Remove ${host}`}
                                onClick={() => hosts.set(hosts.list.filter(h => h !== host))}
                            >
                                Remove
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

/** Runtimes on this computer (and on any host added here) that answered, and what they serve. */
export function LocalRuntimes({ api, hosts, query, onSelect, onFound }: LocalRuntimesProps) {
    const list = hosts?.list ?? []
    const found = useLoad(() => api.local(list.length > 0 ? [...list] : undefined), list.join('|'))
    const answered = found.state === 'ready' ? found.data.runtimes.map(r => r.id).join(' ') : ''
    useEffect(() => onFound?.(answered ? answered.split(' ') : []), [answered, onFound])
    const q = query.trim().toLowerCase()
    const runtimes =
        found.state === 'ready'
            ? found.data.runtimes.filter(r => q === '' || r.name.toLowerCase().includes(q))
            : []
    return (
        <div className="saya-provider-local">
            {found.state === 'loading' && <p role="status">Looking for local models…</p>}
            {found.state === 'error' && (
                <p className="saya-banner" role="alert" data-level="error">
                    {found.message}
                </p>
            )}
            {found.state === 'ready' && found.data.runtimes.length === 0 && (
                <p className="saya-help">No local runtime found. Start one, then check again.</p>
            )}
            {runtimes.length > 0 && (
                <ul className="saya-provider-list">
                    {runtimes.map(r => (
                        <li key={`${r.id}@${r.baseUrl}`}>
                            <button
                                type="button"
                                className="saya-provider-row"
                                onClick={() => onSelect(r)}
                            >
                                <span className="saya-provider-name">{r.name}</span>
                                <span className="saya-help saya-mono">{r.baseUrl}</span>
                                <span className="saya-help">
                                    {plural(r.models.length)} · checked{' '}
                                    {clock(
                                        found.state === 'ready' ? found.data.checkedAt : undefined
                                    )}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            <div className="saya-actions">
                <button type="button" className="saya-btn" onClick={found.reload}>
                    Check again
                </button>
            </div>
            {hosts && (
                <Disclosure label="Advanced settings" open={hosts.list.length > 0}>
                    <AddHost hosts={hosts} />
                </Disclosure>
            )}
        </div>
    )
}
