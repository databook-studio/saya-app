import { useCallback, useEffect, useState } from 'react'
import { hostError } from '../state/worktrees'
import { Group, Row } from './kit'

/** A copy of a project that no chat uses any more. */
export interface LeftCopy {
    path: string
    branch: string
    repo: string
    /** Why it cannot be removed from here; empty when nothing in it would be lost. */
    stays: string
    /** What removing it takes that Git does not count; empty when nothing. */
    takes?: string
}

export interface CopiesApi {
    list(): Promise<LeftCopy[]>
    reveal(path: string): void
    /** Asks first; resolves whether or not anything was removed. */
    remove(path: string): Promise<void>
}

/** Settings > Chats: the copies that outlived their chats. Nothing at all when there are none. */
export function CopiesGroup({ api }: { api: CopiesApi }) {
    const [copies, setCopies] = useState<LeftCopy[]>([])
    const [problem, setProblem] = useState<string>()
    const read = useCallback(
        () => api.list().then(setCopies, error => setProblem(hostError(error))),
        [api]
    )
    useEffect(() => void read(), [read])
    const remove = (path: string) =>
        void api.remove(path).then(read, error => setProblem(hostError(error)))
    if (copies.length === 0 && !problem) return null
    return (
        <Group
            title="Copies without a chat"
            description="A chat that worked in its own copy of a project left it here."
            card={false}
        >
            {problem && (
                <p className="saya-settings-row-error" role="alert">
                    {problem}
                </p>
            )}
            <ul className="saya-settings-rows">
                {copies.map(copy => (
                    <li key={copy.path}>
                        <Row
                            label={copy.branch.replace(/^saya\//, '')}
                            help={[`Copy of ${copy.repo}, at ${copy.path}.`, copy.stays, copy.takes]
                                .filter(Boolean)
                                .join(' ')}
                        >
                            <button
                                type="button"
                                className="saya-btn"
                                aria-label={`Show in folder: ${copy.branch}`}
                                onClick={() => api.reveal(copy.path)}
                            >
                                Show in folder
                            </button>
                            {!copy.stays && (
                                <button
                                    type="button"
                                    className="saya-btn"
                                    aria-label={`Remove ${copy.branch}`}
                                    onClick={() => remove(copy.path)}
                                >
                                    Remove…
                                </button>
                            )}
                        </Row>
                    </li>
                ))}
            </ul>
        </Group>
    )
}
