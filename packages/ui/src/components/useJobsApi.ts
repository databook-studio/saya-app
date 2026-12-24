import { useMemo } from 'react'
import { jobsFor, type JobsApi } from '../state/extensions'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'

/** The chat in view's job calls, or nothing when the engine has no jobs or the chat is a helper's. */
export function useJobsApi(
    store: SayaStore,
    state: StoreState,
    session: SessionView | undefined
): JobsApi | undefined {
    const id =
        session && !session.readOnly && !state.children[session.sessionId]
            ? session.sessionId
            : undefined
    const offered = state.features.jobs
    return useMemo(() => (offered && id ? jobsFor(store, id) : undefined), [store, offered, id])
}
