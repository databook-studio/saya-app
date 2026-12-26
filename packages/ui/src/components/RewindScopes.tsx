import type { RewindResult, RewindScope } from '@saya/acp-client'

const LABELS: Record<RewindScope, { name: string; hint: string }> = {
    conversation: { name: 'Conversation', hint: 'Drop this message and everything after it.' },
    files: { name: 'Files', hint: 'Put back the files later messages changed.' },
    both: { name: 'Both', hint: 'Files first, then the conversation.' },
}

type Props = {
    scopes: readonly RewindScope[]
    scope: RewindScope
    onScope: (scope: RewindScope) => void
    preview: RewindResult | undefined
    /** Those of its files that did not exist before, so they go away. */
    created: ReadonlySet<string>
    /** Why the engine will not restore files for this message, when it said. */
    filesRefused: string | undefined
}

/** The scope choice and, under it, what the engine's dry run says would change. */
export function RewindScopes({ scopes, scope, onScope, preview, created, filesRefused }: Props) {
    const touchesFiles = scope !== 'conversation'
    const gone = preview?.files.filter(path => created.has(path)) ?? []
    const changed = preview?.files.filter(path => !created.has(path)) ?? []
    const turns = preview?.turnsRemoved ?? 0
    return (
        <>
            <div role="radiogroup" aria-label="What to rewind" className="saya-rewind-scopes">
                {scopes.map(value => (
                    <label key={value} className="saya-rewind-scope">
                        <input
                            type="radio"
                            name="rewind-scope"
                            checked={scope === value}
                            disabled={value !== 'conversation' && filesRefused !== undefined}
                            onChange={() => onScope(value)}
                        />
                        <span>
                            <strong>{LABELS[value].name}</strong> {LABELS[value].hint}
                        </span>
                    </label>
                ))}
            </div>
            {filesRefused && (
                <p className="saya-rewind-note">Files cannot be restored: {filesRefused}</p>
            )}
            {!preview && !filesRefused && (
                <p className="saya-rewind-note">Checking what would change.</p>
            )}
            {preview && scope !== 'files' && (
                <p className="saya-rewind-note">
                    {turns === 1
                        ? '1 later exchange is dropped from the conversation.'
                        : `${turns} later exchanges are dropped from the conversation.`}
                </p>
            )}
            {preview && touchesFiles && (
                <div className="saya-rewind-files">
                    {preview.files.length === 0 ? (
                        <p className="saya-rewind-note">No files would change.</p>
                    ) : (
                        <>
                            <Files title="These files will be put back:" paths={changed} />
                            <Files title="These files will be removed:" paths={gone} />
                        </>
                    )}
                    {preview.commandsRan && (
                        <p className="saya-rewind-note">
                            Files changed by commands are not put back.
                        </p>
                    )}
                    {preview.skipped.length > 0 && (
                        <p className="saya-rewind-note">
                            Left alone because they changed since: {preview.skipped.join(', ')}
                        </p>
                    )}
                </div>
            )}
        </>
    )
}

function Files({ title, paths }: { title: string; paths: readonly string[] }) {
    if (paths.length === 0) return null
    return (
        <>
            <p className="saya-rewind-note">{title}</p>
            <ul className="saya-mono">
                {paths.map(path => (
                    <li key={path}>{path}</li>
                ))}
            </ul>
        </>
    )
}
