import { useState } from 'react'
import type { GrantEntry } from '@saya/acp-client'
import { ConfirmDialog } from '../primitives'
import { describe, useLoad } from '../panel/useLoad'
import type { ChatPages } from './chat-pages'

type Props = { pages: ChatPages & Required<Pick<ChatPages, 'grants'>> }

const REMOVED: Record<string, string> = {
    now: 'Removed. SAYA asks again the next time it needs this.',
    'next sessions':
        'Removed. New chats ask again; chats already running keep the rules they loaded.',
}

/** What the chat may do without asking: this chat's answers and the folder's saved rules. */
export function PermissionsSection({ pages }: Props) {
    const { grants, sessionId } = pages
    const loaded = useLoad(
        () => (sessionId ? grants.list() : Promise.resolve(undefined)),
        `${sessionId}`
    )
    const [asking, setAsking] = useState<GrantEntry>()
    const [result, setResult] = useState<string>()
    const [failure, setFailure] = useState<string>()
    const remove = async (entry: GrantEntry) => {
        setAsking(undefined)
        setFailure(undefined)
        try {
            const done = await grants.remove(entry.id)
            setResult(
                done.removed
                    ? (REMOVED[done.effective ?? ''] ?? 'Removed.')
                    : 'It was already gone.'
            )
            loaded.reload()
        } catch (e) {
            setFailure(describe(e))
        }
    }
    const data = loaded.state === 'ready' ? loaded.data : undefined
    const mine = data?.grants.filter(g => g.scope === 'session') ?? []
    const folder = data?.grants.filter(g => g.scope === 'folder') ?? []
    const group = (label: string, entries: GrantEntry[]) =>
        entries.length > 0 && (
            <>
                <h3 className="saya-section-title">{label}</h3>
                <ul className="saya-settings-rows" aria-label={label}>
                    {entries.map(entry => (
                        <li key={entry.id} className="saya-settings-row">
                            <div className="saya-settings-row-main">
                                <span className="saya-mono">{entry.rule}</span>
                                {entry.calls !== undefined && (
                                    <span className="saya-field-hint">
                                        Used {entry.calls} {entry.calls === 1 ? 'time' : 'times'}
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                className="saya-btn"
                                aria-label={`Remove ${entry.rule}`}
                                onClick={() => setAsking(entry)}
                            >
                                Remove
                            </button>
                        </li>
                    ))}
                </ul>
            </>
        )
    return (
        <>
            <p className="saya-field-hint">
                What SAYA may already do without asking. Removing one makes it ask again. You cannot
                add or widen a permission here: it is given when you answer an approval.
            </p>
            {!sessionId && <p className="saya-empty">Open a chat to see its permissions.</p>}
            {loaded.state === 'error' && (
                <p className="saya-banner" role="alert" data-level="error">
                    {loaded.message}
                </p>
            )}
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            {result && <p role="status">{result}</p>}
            {data?.diagnostics?.map(line => (
                <p key={line} className="saya-field-hint">
                    {line}
                </p>
            ))}
            {data && data.grants.length === 0 && (
                <p className="saya-empty">Nothing is allowed without asking yet.</p>
            )}
            {group('Allowed in this chat', mine)}
            {group(`Always allowed in ${pages.folder}`, folder)}
            {asking && (
                <ConfirmDialog
                    title="Remove this permission?"
                    description={
                        asking.scope === 'session'
                            ? 'SAYA will ask again the next time it needs this in this chat.'
                            : 'SAYA will ask again in new chats in this folder. Chats already running keep the rules they loaded.'
                    }
                    detail={asking.rule}
                    confirmLabel="Remove"
                    onConfirm={() => void remove(asking)}
                    onCancel={() => setAsking(undefined)}
                />
            )}
        </>
    )
}
