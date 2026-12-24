import { GitBranch, GitCommitHorizontal } from 'lucide-react'
import { useState } from 'react'
import type { GitWriteHost } from './host-types'
import { useGitAction } from './useGitAction'
import { useLoad } from './useLoad'

type Props = {
    write: GitWriteHost
    folder: string
    refreshKey: number
    onChanged: () => void
}

/** The current branch with "New branch…", and the latest commit. */
export function GitBranchBar({ write, folder, refreshKey, onChanged }: Props) {
    const branch = useLoad(() => write.branch(folder), folder, refreshKey)
    const last = useLoad(() => write.lastCommit(folder), folder, refreshKey)
    const [naming, setNaming] = useState(false)
    const [name, setName] = useState('')
    const action = useGitAction(onChanged)
    const create = async () => {
        if (!name.trim()) return
        if (await action.run(() => write.newBranch(folder, name))) {
            setName('')
            setNaming(false)
        }
    }
    const latest = last.state === 'ready' ? last.data : null
    return (
        <div>
            <div className="saya-git-bar">
                <GitBranch size={14} aria-hidden="true" />
                <span className="saya-mono">
                    {branch.state === 'ready' ? (branch.data ?? 'No branch') : '…'}
                </span>
                {!naming && (
                    <button type="button" className="saya-btn" onClick={() => setNaming(true)}>
                        New branch…
                    </button>
                )}
            </div>
            {naming && (
                <form
                    className="saya-git-form"
                    aria-label="New branch"
                    onSubmit={event => {
                        event.preventDefault()
                        void create()
                    }}
                >
                    <input
                        type="text"
                        aria-label="Branch name"
                        placeholder="feature/name"
                        value={name}
                        maxLength={200}
                        // eslint-disable-next-line jsx-a11y/no-autofocus
                        autoFocus
                        onChange={event => setName(event.target.value)}
                        onKeyDown={event => {
                            if (event.key === 'Escape') setNaming(false)
                        }}
                    />
                    <p className="saya-git-note">The project's Git hooks are not run.</p>
                    <div className="saya-git-bar">
                        <button
                            type="submit"
                            className="saya-btn"
                            data-variant="primary"
                            disabled={!name.trim() || action.busy}
                        >
                            Create branch
                        </button>
                        <button type="button" className="saya-btn" onClick={() => setNaming(false)}>
                            Cancel
                        </button>
                    </div>
                </form>
            )}
            {action.error && (
                <p className="saya-git-error" role="alert">
                    {action.error}
                </p>
            )}
            {latest && (
                <p className="saya-git-note">
                    <GitCommitHorizontal size={12} aria-hidden="true" /> <span>Last commit </span>
                    <span className="saya-mono">{latest.sha}</span>
                    {` ${latest.subject}`}
                </p>
            )}
        </div>
    )
}
