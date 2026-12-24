import type { ReactNode } from 'react'
import type { GitTrustHost } from './host-types'
import { useGitAction } from './useGitAction'
import { useLoad } from './useLoad'

type Props = {
    trust: GitTrustHost | undefined
    folder: string
    refreshKey: number
    onTrusted: () => void
    /** What to say when the folder's settings are not the reason. */
    otherwise: ReactNode
}

/** Why git is not used in this folder, when its own settings are the reason. */
export function GitTrust({ trust, folder, refreshKey, onTrusted, otherwise }: Props) {
    const loaded = useLoad(
        () => (trust ? trust.blocked(folder) : Promise.resolve([])),
        folder,
        refreshKey
    )
    const action = useGitAction(onTrusted)
    if (loaded.state === 'loading') return <p className="saya-empty">Loading…</p>
    const names = loaded.state === 'ready' ? loaded.data : []
    if (!trust || names.length === 0) return otherwise
    return (
        <div className="saya-banner" data-level="warning">
            <p>
                This folder&apos;s Git settings run programs, so SAYA has not run Git here. Trust
                them only if you know where the folder came from.
            </p>
            <ul aria-label="Settings that run programs">
                {names.map(name => (
                    <li key={name} className="saya-mono">
                        {name}
                    </li>
                ))}
            </ul>
            <button
                type="button"
                className="saya-btn"
                disabled={action.busy}
                onClick={() => void action.run(() => trust.grant(folder))}
            >
                Trust this folder&apos;s Git settings
            </button>
            {action.error && (
                <p className="saya-git-error" role="alert">
                    {action.error}
                </p>
            )}
        </div>
    )
}
