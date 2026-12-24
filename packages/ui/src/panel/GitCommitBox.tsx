import { useState } from 'react'
import type { GitCommit, GitWriteHost } from './host-types'
import { useGitAction } from './useGitAction'

type Props = {
    write: GitWriteHost
    folder: string
    staged: number
    onCommitted: (commit: GitCommit) => void
}

/** The commit message and its button: off until something is staged and a message is written. */
export function GitCommitBox({ write, folder, staged, onCommitted }: Props) {
    const [message, setMessage] = useState('')
    const { busy, error, run } = useGitAction(() => undefined)
    const ready = staged > 0 && message.trim() !== '' && !busy
    const commit = async () => {
        const made = await run(() => write.commit(folder, message))
        if (!made) return
        setMessage('')
        onCommitted(made)
    }
    return (
        <form
            className="saya-git-form"
            aria-label="Commit"
            onSubmit={event => {
                event.preventDefault()
                if (ready) void commit()
            }}
        >
            <textarea
                aria-label="Commit message"
                placeholder="Commit message"
                value={message}
                maxLength={10000}
                onChange={event => setMessage(event.target.value)}
            />
            <button
                type="submit"
                className="saya-btn"
                data-variant="primary"
                disabled={!ready}
                title="Commit hooks are not run by the app."
            >
                {staged > 0 ? `Commit ${staged} staged` : 'Commit'}
            </button>
            <p className="saya-git-note">Commit hooks are not run by the app.</p>
            {error && (
                <p className="saya-git-error" role="alert">
                    {error}
                </p>
            )}
        </form>
    )
}
