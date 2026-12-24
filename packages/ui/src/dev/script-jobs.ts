/** A background job the scripted engine "runs". Invented output; nothing is executed. */
export interface Job {
    id: string
    command: string
    status: 'running' | 'exited' | 'killed'
    exitCode?: number
    startedAt: string
}

export const JOB_TEXT = 'watching src/\nbuild ok in 1.2s\nwaiting for changes...\n'

/** The jobs of every chat, by chat. */
export class Jobs {
    private readonly jobs = new Map<string, Job[]>()

    start(sessionId: string, command: string): Job {
        const list = this.jobs.get(sessionId) ?? []
        const job: Job = {
            id: `${sessionId}:${list.length + 1}`,
            command,
            status: 'running',
            startedAt: new Date().toISOString(),
        }
        this.jobs.set(sessionId, [...list, job])
        return job
    }

    list(sessionId: string): Job[] {
        return this.jobs.get(sessionId) ?? []
    }

    find(jobId: string): Job | undefined {
        return [...this.jobs.values()].flat().find(j => j.id === jobId)
    }

    /** Stops a running job; one that already ended keeps its own outcome. */
    stop(jobId: string): Job | undefined {
        const job = this.find(jobId)
        if (job?.status === 'running') job.status = 'killed'
        return job
    }

    output(jobId: string) {
        const job = this.find(jobId)
        if (!job) return undefined
        return {
            text: JOB_TEXT,
            offset: 0,
            nextOffset: JOB_TEXT.length,
            totalBytes: JOB_TEXT.length,
            droppedBytes: 0,
            status: job.status,
            ...(job.exitCode === undefined ? {} : { exitCode: job.exitCode }),
        }
    }
}
