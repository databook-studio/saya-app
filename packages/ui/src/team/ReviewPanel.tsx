import type { TeamApply, TeamReview } from '@saya/acp-client'
import { useEffect, useState } from 'react'
import { errorMessage } from '../state/engine-status'
import { PatchView } from '../panel/PatchView'

type Props = {
    name: string
    review: (signal: AbortSignal) => Promise<TeamReview>
    apply: () => Promise<TeamApply>
    onClose: () => void
}

const plural = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`

/**
 * What a writing worker changed in its own checkout: the files with their counts and the diff.
 * Apply asks the engine, which asks the person first; the answer is shown in place.
 */
export function ReviewPanel({ name, review, apply, onClose }: Props) {
    const [data, setData] = useState<TeamReview | undefined>()
    const [error, setError] = useState<string | undefined>()
    const [applying, setApplying] = useState(false)
    const [applied, setApplied] = useState<number | undefined>()

    useEffect(() => {
        const stop = new AbortController()
        review(stop.signal).then(
            r => !stop.signal.aborted && setData(r),
            e => !stop.signal.aborted && setError(errorMessage(e))
        )
        // Leaving the panel ends the wait; the engine's late answer is ignored.
        return () => stop.abort()
        // The review is read once, when it is opened.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const run = async () => {
        setApplying(true)
        setError(undefined)
        try {
            setApplied((await apply()).files.length)
        } catch (e) {
            setError(errorMessage(e))
        } finally {
            setApplying(false)
        }
    }

    return (
        <section className="saya-team-review" aria-label={`Changes from ${name}`}>
            {data && (
                <>
                    <ul className="saya-team-review-files" aria-label="Changed files">
                        {data.files.map(f => (
                            <li key={f.path}>
                                <span className="saya-mono">{f.path}</span>{' '}
                                <span className="saya-team-added">{`+${f.added}`}</span>{' '}
                                <span className="saya-team-removed">{`−${f.removed}`}</span>
                            </li>
                        ))}
                    </ul>
                    <PatchView path="" text={data.diff} truncated={data.truncated} />
                </>
            )}
            {error && (
                <p role="alert" className="saya-team-error">
                    {error}
                </p>
            )}
            {applying && <p role="status">Waiting for your approval…</p>}
            {applied !== undefined && <p role="status">{`Applied ${plural(applied)}`}</p>}
            <div className="saya-team-actions">
                {applied === undefined && (
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="primary"
                        aria-label={`Apply changes from ${name}`}
                        disabled={applying || !data}
                        onClick={() => void run()}
                    >
                        Apply
                    </button>
                )}
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    aria-label={`Close review of ${name}`}
                    disabled={applying}
                    onClick={onClose}
                >
                    Close
                </button>
            </div>
        </section>
    )
}
