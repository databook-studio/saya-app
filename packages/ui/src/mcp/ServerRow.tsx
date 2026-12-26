import type { ReactNode } from 'react'
import type { McpServerRow, McpTestResult } from '@saya/acp-client'
import { StatusText } from '../settings/kit'
import { TestWaiting } from './TestWaiting'
import { TestOutcome } from './TestOutcome'
import { keyText, warningText } from './words'

type Props = {
    server: McpServerRow
    result: McpTestResult | undefined
    testing: boolean
    /** The longest a test takes. */
    seconds?: number | undefined
    busy: boolean
    onTest(): void
    onCancelTest(): void
    onEdit(): void
    onRemove(): void
    /** Absent: the engine cannot save it so. */
    onSetSignIn: (() => void) | undefined
    /** Its sign-in, where it has one. */
    children?: ReactNode
}

/** Why a server cannot be changed here, in words. */
function locked(server: McpServerRow): string | undefined {
    if (server.editable) return undefined
    if (server.layer === 'project')
        return `Set by this folder’s own settings file, so it is changed there.${
            server.used ? '' : ' It is not started.'
        }`
    return 'Set by a stronger setting than your own file, such as an environment variable, so it cannot be changed here.'
}

const unreadable = (s: McpServerRow) =>
    s.warnings.some(w => w.reason === 'hidden-secret' || w.reason === 'hidden-characters')

export function ServerRow({ server, result, testing, seconds, busy, children, ...on }: Props) {
    const keys = server.kind === 'program' ? server.env : server.headers
    const reason = locked(server)
    return (
        <li className="saya-settings-row saya-mcp-server" aria-label={server.name}>
            <div className="saya-mcp-head">
                <strong className="saya-label">{server.name}</strong>
                <span className="saya-help">
                    {server.kind === 'program' ? 'Program' : 'Web address'}
                </span>
            </div>
            <code className="saya-mcp-line">
                {server.kind === 'program'
                    ? [server.command, ...server.args].join(' ')
                    : server.url}
            </code>
            {keys.map(k => (
                <p key={k.name} className="saya-help">
                    {keyText(k)}
                </p>
            ))}
            {server.warnings.map((w, i) => (
                <p key={i}>
                    <StatusText tone="warning">{warningText(w)}</StatusText>
                </p>
            ))}
            {reason && <p className="saya-help">{reason}</p>}
            {children}
            {result && (
                <TestOutcome
                    result={result}
                    signsIn={server.kind === 'web' && server.signIn}
                    onSetSignIn={server.editable ? on.onSetSignIn : undefined}
                />
            )}
            {!result && server.used && <p className="saya-help">Not tested since SAYA started.</p>}
            {testing && (
                <TestWaiting kind={server.kind} seconds={seconds} onCancel={on.onCancelTest} />
            )}
            <div className="saya-actions">
                {server.used && (
                    <button type="button" className="saya-btn" disabled={busy} onClick={on.onTest}>
                        {testing ? 'Testing…' : 'Test'}
                    </button>
                )}
                {server.editable && !unreadable(server) && (
                    <button type="button" className="saya-btn" disabled={busy} onClick={on.onEdit}>
                        Change
                    </button>
                )}
                {server.editable && (
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="danger-text"
                        disabled={busy}
                        onClick={on.onRemove}
                    >
                        Remove
                    </button>
                )}
            </div>
            {server.editable && unreadable(server) && (
                <p className="saya-help">
                    Parts of it cannot be shown here, so change it in your settings file.
                </p>
            )}
        </li>
    )
}
