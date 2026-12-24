import { Square, Terminal } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { JobStatus, JobSummary } from '@saya/acp-client'
import type { JobsApi } from '../state/extensions'
import { relativeTime } from '../utils/format'
import { JOB_POLL_MS, JobOutput } from './JobOutput'
import { describe, useLoad } from './useLoad'

type Props = {
    api: JobsApi
    /** Nothing is read while the pane is out of sight. */
    visible: boolean
    /** The chat is running a turn: a job may start at any moment. */
    busy: boolean
}

export const jobStatusText = (job: JobSummary): string => {
    const labels: Record<JobStatus, string> = {
        running: 'Running',
        exited: job.exitCode === undefined ? 'Exited' : `Exited with code ${job.exitCode}`,
        killed: 'Stopped',
        cancelled: 'Cancelled',
    }
    return labels[job.status]
}

/** Commands the chat started in the background: their state, their output, and Stop. */
export function JobsPane({ api, visible, busy }: Props) {
    const [open, setOpen] = useState<string>()
    return visible ? <Live api={api} busy={busy} open={open} onOpen={setOpen} /> : null
}

type LiveProps = Pick<Props, 'api' | 'busy'> & {
    open: string | undefined
    onOpen: (id: string | undefined) => void
}

function Live({ api, busy, open, onOpen }: LiveProps) {
    const [tick, setTick] = useState(0)
    const [stopping, setStopping] = useState<string>()
    const [failure, setFailure] = useState<string>()
    const loaded = useLoad(() => api.list(), 'jobs', tick)
    const jobs = loaded.state === 'ready' ? loaded.data : undefined
    // Asked again every 2 s while a job runs or a turn might start one; idle otherwise.
    const polling = busy || (jobs?.some(job => job.status === 'running') ?? false)
    useEffect(() => {
        if (!polling) return
        const timer = setInterval(() => setTick(n => n + 1), JOB_POLL_MS)
        return () => clearInterval(timer)
    }, [polling])

    const viewing = jobs?.find(job => job.id === open)
    if (viewing) return <JobOutput api={api} job={viewing} onBack={() => onOpen(undefined)} />

    const stop = async (job: JobSummary) => {
        setStopping(job.id)
        setFailure(undefined)
        try {
            await api.stop(job.id)
            loaded.reload()
        } catch (e) {
            setFailure(describe(e))
        } finally {
            setStopping(undefined)
        }
    }
    return (
        <>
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
            {jobs?.length === 0 && (
                <p className="saya-empty">
                    No jobs in this chat. A job is a command SAYA runs in the background, such as a
                    dev server.
                </p>
            )}
            {jobs && jobs.length > 0 && (
                <ul className="saya-jobs" aria-label="Jobs">
                    {jobs.map(job => (
                        <li key={job.id} className="saya-job" data-status={job.status}>
                            <span className="saya-mono saya-job-command">{job.command}</span>
                            <span className="saya-job-meta">
                                <span>{jobStatusText(job)}</span>
                                {job.startedAt && <span>{relativeTime(job.startedAt)}</span>}
                            </span>
                            <span className="saya-job-actions">
                                <button
                                    type="button"
                                    className="saya-btn"
                                    aria-label={`Output of ${job.command}`}
                                    onClick={() => onOpen(job.id)}
                                >
                                    <Terminal size={14} aria-hidden="true" />
                                    Output
                                </button>
                                {job.status === 'running' && (
                                    <button
                                        type="button"
                                        className="saya-btn"
                                        aria-label={`Stop ${job.command}`}
                                        disabled={stopping === job.id}
                                        onClick={() => void stop(job)}
                                    >
                                        <Square size={12} aria-hidden="true" />
                                        Stop
                                    </button>
                                )}
                            </span>
                        </li>
                    ))}
                </ul>
            )}
        </>
    )
}
