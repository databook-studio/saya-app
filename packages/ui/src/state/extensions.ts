import { JOB_PAGE_BYTES, type JobOutput, type JobStop, type JobSummary } from '@saya/acp-client'
import type { SayaStore } from './store'

/** The job calls a chat's Jobs pane makes, already bound to the chat. */
export interface JobsApi {
    list(): Promise<JobSummary[]>
    output(jobId: string, offset: number): Promise<JobOutput>
    stop(jobId: string): Promise<JobStop>
}

/** The chat's job calls. Each goes straight to the engine; nothing is cached or decided here. */
export function jobsFor(store: SayaStore, sessionId: string): JobsApi {
    const { saya } = store.client
    return {
        list: () => saya.jobsList(sessionId),
        output: (jobId, offset) => saya.jobsOutput(jobId, { offset, limit: JOB_PAGE_BYTES }),
        stop: jobId => saya.jobsStop(jobId),
    }
}
