import { ChevronLeft } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { JobStatus, JobSummary } from '@saya/acp-client'
import { IconButton } from '../primitives'
import type { JobsApi } from '../state/extensions'
import { stripAnsi } from '../utils/ansi'
import { describe } from './useLoad'

/** The engine keeps the last 256 KiB of a job's output; so does this view. */
const KEEP_CHARS = 262_144
export const JOB_POLL_MS = 2000

type View = { text: string; next: number; total: number; dropped: number; status: JobStatus }

type Props = { api: JobsApi; job: JobSummary; onBack: () => void }

/** One job's output, read in pages from the start and followed while the job runs. */
export function JobOutput({ api, job, onBack }: Props) {
    const [view, setView] = useState<View>({
        text: '',
        next: 0,
        total: 0,
        dropped: 0,
        status: job.status,
    })
    const [error, setError] = useState<string>()
    const next = useRef(0)
    const reading = useRef(false)
    const live = useRef(true)
    useEffect(() => {
        live.current = true
        return () => {
            live.current = false
        }
    }, [])

    const read = async () => {
        if (reading.current) return
        reading.current = true
        try {
            const page = await api.output(job.id, next.current)
            if (!live.current) return
            next.current = page.nextOffset
            setError(undefined)
            setView(old => ({
                text: (old.text + stripAnsi(page.text)).slice(-KEEP_CHARS),
                next: page.nextOffset,
                total: page.totalBytes,
                dropped: old.dropped + page.droppedBytes,
                status: page.status,
            }))
        } catch (e) {
            if (live.current) setError(describe(e))
        } finally {
            reading.current = false
        }
    }
    const first = useRef(read)
    useEffect(() => void first.current(), [])
    const running = view.status === 'running'
    useEffect(() => {
        if (!running) return
        const timer = setInterval(() => void first.current(), JOB_POLL_MS)
        return () => clearInterval(timer)
    }, [running])

    return (
        <section className="saya-job-output">
            <div className="saya-pane-head">
                <IconButton label="Back to jobs" icon={ChevronLeft} onClick={onBack} />
                <h3 className="saya-mono">{job.command}</h3>
            </div>
            {view.dropped > 0 && (
                <p className="saya-field-hint">Earlier output is no longer kept.</p>
            )}
            <pre className="saya-mono saya-job-text" aria-label={`Output of ${job.command}`}>
                {view.text}
            </pre>
            {error && (
                <p className="saya-banner" role="alert" data-level="error">
                    {error}
                </p>
            )}
            {view.next < view.total && (
                <button type="button" className="saya-btn" onClick={() => void read()}>
                    Load more
                </button>
            )}
        </section>
    )
}
