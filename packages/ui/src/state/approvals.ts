import {
    type AcpClient,
    type PermissionDecision,
    type PermissionHandler,
    type PermissionRequest,
} from '@saya/acp-client'
import { Observable } from './observable'

export interface PendingApproval {
    /** Local id for this prompt only. An answer never carries to another prompt. */
    id: number
    request: PermissionRequest
}

const DENIED: PermissionDecision = { outcome: 'cancelled' }

/**
 * Holds the engine's approval requests until the user answers each one. Nothing here ever
 * answers for the user: a request ends only by an explicit choice, a denial, or because the
 * engine made it stale (turn cancelled, session closed), which also answers it as a denial.
 */
export class ApprovalBroker extends Observable<readonly PendingApproval[]> {
    private nextId = 1
    private readonly settle = new Map<number, (decision: PermissionDecision) => void>()

    constructor() {
        super([])
    }

    /** Attach with `client.onPermissionRequest`. */
    readonly handler: PermissionHandler = (request, { signal }) =>
        new Promise<PermissionDecision>(resolve => {
            if (signal.aborted) return resolve(DENIED)
            const id = this.nextId++
            const finish = (decision: PermissionDecision) => {
                if (!this.settle.delete(id)) return
                signal.removeEventListener('abort', onAbort)
                this.set(this.snapshot.filter(p => p.id !== id))
                resolve(decision)
            }
            const onAbort = () => finish(DENIED)
            this.settle.set(id, finish)
            signal.addEventListener('abort', onAbort, { once: true })
            this.set([...this.snapshot, { id, request }])
        })

    /** The user picked one of the options the engine offered. Anything else is a denial. */
    choose(id: number, optionId: string): void {
        const pending = this.snapshot.find(p => p.id === id)
        const offered = pending?.request.options.some(o => o.optionId === optionId)
        this.settle.get(id)?.(offered ? { outcome: 'selected', optionId } : DENIED)
    }

    /** Escape, close, or Reject without an option: a denial. */
    deny(id: number): void {
        this.settle.get(id)?.(DENIED)
    }

    /** Denies everything waiting (the session or the shell is going away). */
    denyAll(): void {
        for (const id of [...this.settle.keys()]) this.deny(id)
    }
}

const brokers = new WeakMap<AcpClient, ApprovalBroker>()

/** The one broker of a client. The shell attaches it with `client.onPermissionRequest`. */
export function brokerFor(client: AcpClient): ApprovalBroker {
    let broker = brokers.get(client)
    if (!broker) {
        broker = new ApprovalBroker()
        brokers.set(client, broker)
    }
    return broker
}
