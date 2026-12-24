import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'

/**
 * What a relaunch would cut off, in words; empty when nothing would. A chat at work, a question
 * or approval that waits, or a helper still running.
 */
export function blockers(state: StoreState, needsYou: ReadonlySet<string>): string[] {
    const out: string[] = []
    if (Object.values(state.sessions).some(view => view.turn.status !== 'idle'))
        out.push('Waiting for a chat to finish.')
    if (needsYou.size > 0) out.push('Waiting for your answer in a chat.')
    if (Object.values(state.children).some(child => child.status === 'running'))
        out.push('Waiting for a helper to finish.')
    return out
}

export const JOB_BLOCKER = 'Waiting for a background command to finish.'

/** The engine's own word on background commands; a chat that cannot say counts as busy. */
export async function hasRunningCommand(store: SayaStore): Promise<boolean> {
    const { features, sessions } = store.getSnapshot()
    if (!features.jobs) return false
    const each = Object.keys(sessions).map(async id => {
        try {
            const jobs = await store.client.saya.jobsList(id)
            return jobs.some(job => job.status === 'running')
        } catch {
            return true
        }
    })
    return (await Promise.all(each)).includes(true)
}
