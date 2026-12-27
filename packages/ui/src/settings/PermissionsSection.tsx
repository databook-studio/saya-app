import { ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import type { GrantEntry } from '@saya/acp-client'
import { ConfirmDialog } from '../primitives'
import { describe, useLoad } from '../panel/useLoad'
import type { ChatPages } from './chat-pages'
import { EmptyState, Group } from './kit'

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
            <Group title={label} card={false}>
                <ul className="saya-settings-rows" aria-label={label}>
                    {entries.map(entry => (
                        <li key={entry.id} className="saya-settings-row">
                            <div className="saya-settings-row-main">
                                <span className="saya-label saya-mono">{entry.rule}</span>
                                {entry.calls !== undefined && (
                                    <span className="saya-help">
                                        Used {entry.calls} {entry.calls === 1 ? 'time' : 'times'}
                                    </span>
                                )}
                            </div>
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="danger-text"
                                aria-label={`Remove ${entry.rule}`}
                                onClick={() => setAsking(entry)}
                            >
                                Remove
                            </button>
                        </li>
                    ))}
                </ul>
            </Group>
        )
    return (
        <>
            {!sessionId && (
                <EmptyState icon={ShieldCheck} title="Open a chat to see its permissions.">
                    What you allow when answering an approval is listed here.
                </EmptyState>
            )}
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
            {result && (
                <p className="saya-help" role="status">
                    {result}
                </p>
            )}
            {data?.diagnostics?.map(line => (
                <p key={line} className="saya-help">
                    {line}
                </p>
            ))}
            {data && data.grants.length === 0 && (
                <EmptyState icon={ShieldCheck} title="Nothing is allowed without asking yet.">
                    When you answer an approval with “always”, it is listed here.
                </EmptyState>
            )}
            {group('Allowed in this chat', mine)}
            {group(
                pages.noFolder ? 'Saved for this chat' : `Always allowed in ${pages.folder}`,
                folder
            )}
            {asking && (
                <ConfirmDialog
                    title="Remove this permission?"
                    description={
                        asking.scope === 'session' || pages.noFolder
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
