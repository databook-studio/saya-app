import { RefreshCw } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'
import { IconButton } from '../primitives'
import { GitBranchBar } from './GitBranchBar'
import { GitChangeRow } from './GitChangeRow'
import { GitCommitBox } from './GitCommitBox'
import { GitTrust } from './GitTrust'
import type { GitChange, GitHost } from './host-types'
import { isBinaryPatch } from './patch-lines'
import { PatchView } from './PatchView'
import { UnshownInFolder, type FolderFiles } from './UnshownFile'
import { useGitAction } from './useGitAction'
import { useLoad } from './useLoad'

type Props = {
    git: GitHost
    folder: string
    /** Bumps when something outside (a finished turn) wants the list read again. */
    refreshKey: number
    /** Reads and opens a file that is not text. Absent: git's own line is shown. */
    from?: FolderFiles | undefined
    /** Receives a finished comment on a diff line (the shell puts it in the composer). */
    onComment?: ((text: string) => void) | undefined
    /** More that only a readable repository can do (publishing), under the commit box. */
    footer?: ReactNode
}

/**
 * "Working tree": the folder's real git changes against HEAD. With a host that can write, each
 * file has a stage box and a discard button, and the pane commits and starts branches.
 */
export function GitChanges({ git, folder, refreshKey, from, onComment, footer }: Props) {
    const [bump, setBump] = useState(0)
    const key = refreshKey + bump
    const status = useLoad(() => git.status(folder), folder, key)
    const { reload } = status
    const [selected, setSelected] = useState<GitChange | null>(null)
    // Without git, or outside a repository, the status says why and nothing else can work.
    const write = status.state === 'error' ? undefined : git.write
    const changed = useCallback(() => setBump(n => n + 1), [])
    const action = useGitAction(changed)
    const changes = status.state === 'ready' ? status.data.changes : []
    const staged = changes.filter(c => c.staged).length
    const unstaged = changes.some(c => c.unstaged || c.staged !== true)
    return (
        <section aria-label="Working tree">
            <div className="saya-file-head">
                <h3>Working tree</h3>
                <IconButton label="Refresh" icon={RefreshCw} size={14} onClick={reload} />
            </div>
            {write && (
                <GitBranchBar write={write} folder={folder} refreshKey={key} onChanged={changed} />
            )}
            {status.state === 'loading' && <p className="saya-empty">Loading…</p>}
            {status.state === 'error' && (
                <GitTrust
                    trust={git.trust}
                    folder={folder}
                    refreshKey={key}
                    onTrusted={changed}
                    otherwise={<p className="saya-empty">{status.message}</p>}
                />
            )}
            {status.state === 'ready' && changes.length === 0 && (
                <p className="saya-empty">No uncommitted changes.</p>
            )}
            {write && changes.length > 0 && (
                <div className="saya-git-bar">
                    <button
                        type="button"
                        className="saya-btn"
                        disabled={!unstaged || action.busy}
                        onClick={() => void action.run(() => write.stageAll(folder))}
                    >
                        Stage all
                    </button>
                    <span className="saya-git-note">{`${staged} staged`}</span>
                </div>
            )}
            {action.error && (
                <p className="saya-git-error" role="alert">
                    {action.error}
                </p>
            )}
            {status.state === 'ready' && (
                <ul className="saya-activity" aria-label="Changed files in the working tree">
                    {changes.map(change => (
                        <li key={change.path}>
                            <GitChangeRow
                                change={change}
                                selected={selected?.path === change.path}
                                busy={action.busy}
                                onSelect={() =>
                                    setSelected(selected?.path === change.path ? null : change)
                                }
                                onToggle={
                                    write
                                        ? () =>
                                              void action.run(() =>
                                                  change.staged && !change.unstaged
                                                      ? write.unstage(folder, [change.path])
                                                      : write.stage(folder, [change.path])
                                              )
                                        : undefined
                                }
                                onDiscard={
                                    write
                                        ? () =>
                                              void action.run(() =>
                                                  write.discard(folder, change.path)
                                              )
                                        : undefined
                                }
                            />
                            {selected?.path === change.path && (
                                <ChangeDiff
                                    git={git}
                                    folder={folder}
                                    change={change}
                                    refreshKey={key}
                                    from={from}
                                    onComment={onComment}
                                />
                            )}
                        </li>
                    ))}
                    {status.data.truncated && (
                        <li className="saya-empty">Showing the first 200 files.</li>
                    )}
                </ul>
            )}
            {write && (
                <GitCommitBox
                    write={write}
                    folder={folder}
                    staged={staged}
                    onCommitted={() => {
                        setSelected(null)
                        changed()
                    }}
                />
            )}
            {status.state !== 'error' && footer}
        </section>
    )
}

type DiffProps = Omit<Props, 'footer'> & { change: GitChange }

function ChangeDiff({ git, folder, change, refreshKey, from, onComment }: DiffProps) {
    const diff = useLoad(
        () => git.diff(folder, change.path, change.status === 'U'),
        `${folder}\0${change.path}`,
        refreshKey
    )
    if (diff.state === 'loading') return <p className="saya-empty">Loading…</p>
    if (diff.state === 'error') return <p className="saya-empty">{diff.message}</p>
    if (from && isBinaryPatch(diff.data.text))
        return <UnshownInFolder path={change.path} from={from} refreshKey={refreshKey} />
    return (
        <PatchView
            path={change.path}
            text={diff.data.text}
            truncated={diff.data.truncated}
            onComment={onComment}
        />
    )
}
