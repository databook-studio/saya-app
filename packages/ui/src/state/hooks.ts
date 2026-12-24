import type { AcpClient } from '@saya/acp-client'
import { useEffect, useSyncExternalStore } from 'react'
import { brokerFor, type ApprovalBroker, type PendingApproval } from './approvals'
import type { DraftBook } from './draft-book'
import type { Observable } from './observable'
import { SayaStore } from './store'
import type { SessionView, StoreState } from './types'

const stores = new WeakMap<AcpClient, SayaStore>()

/** One store per client: remounting the shell keeps its sessions and its single event pump. */
export function storeFor(client: AcpClient, drafts?: DraftBook): SayaStore {
    let store = stores.get(client)
    if (!store) {
        store = new SayaStore(client, drafts)
        stores.set(client, store)
    }
    return store
}

/** The shared store for a client, started once. A workspace is optional: no folder, no chat. */
export function useSayaClient(
    client: AcpClient,
    workspace?: string,
    drafts?: DraftBook
): SayaStore {
    const store = storeFor(client, drafts)
    useEffect(() => {
        void store.start(workspace)
    }, [store, workspace])
    return store
}

export function useStoreState(store: SayaStore): StoreState {
    return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

/** The session the user is looking at, or undefined before one is open. */
export function useSession(store: SayaStore): SessionView | undefined {
    const state = useStoreState(store)
    return state.activeId ? state.sessions[state.activeId] : undefined
}

/**
 * The approval requests waiting on the user. While the caller is mounted its broker is the
 * client's approval handler; unmounting denies whatever is still waiting.
 */
export function useApprovals(client: AcpClient): {
    pending: readonly PendingApproval[]
    broker: ApprovalBroker
} {
    const broker = brokerFor(client)
    useEffect(() => {
        const detach = client.onPermissionRequest(broker.handler)
        return () => {
            detach()
            broker.denyAll()
        }
    }, [client, broker])
    const pending = useSyncExternalStore(broker.subscribe, broker.getSnapshot)
    return { pending, broker }
}

/** The current value of any observable store. */
export function useObservable<T>(source: Observable<T>): T {
    return useSyncExternalStore(source.subscribe, source.getSnapshot)
}
