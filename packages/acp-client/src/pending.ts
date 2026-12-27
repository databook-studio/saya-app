import { AbortedError, RequestTimeoutError } from './protocol/errors'
import type { JsonRpcId } from './protocol/jsonrpc'

export interface PendingOptions {
    timeoutMs: number
    signal?: AbortSignal
}

interface Entry {
    method: string
    bytes: number
    resolve: (value: unknown) => void
    reject: (error: Error) => void
    cleanup: () => void
}

/** How many abandoned (timed out or aborted) ids are remembered to ignore a late answer. */
const ABANDONED_MEMORY = 256

/** Requests waiting for a response: bounded, each with its own timeout and abort. */
export class PendingRequests {
    private readonly entries = new Map<JsonRpcId, Entry>()
    private readonly abandoned = new Set<JsonRpcId>()

    constructor(private readonly max: number) {}

    get size(): number {
        return this.entries.size
    }

    get full(): boolean {
        return this.entries.size >= this.max
    }

    methodOf(id: JsonRpcId): string | undefined {
        return this.entries.get(id)?.method
    }

    /** The waiting request with the longest line. */
    largest(): JsonRpcId | undefined {
        let found: [JsonRpcId, number] | undefined
        for (const [id, { bytes }] of this.entries)
            if (!found || bytes > found[1]) found = [id, bytes]
        return found?.[0]
    }

    add(
        id: JsonRpcId,
        method: string,
        options: PendingOptions,
        resolve: (value: unknown) => void,
        reject: (error: Error) => void,
        bytes = 0
    ): void {
        const cleanups: Array<() => void> = []
        if (options.timeoutMs > 0) {
            const timer = setTimeout(
                () => this.abandon(id, new RequestTimeoutError(method, options.timeoutMs)),
                options.timeoutMs
            )
            cleanups.push(() => clearTimeout(timer))
        }
        const { signal } = options
        if (signal) {
            const onAbort = () => this.abandon(id, new AbortedError(method))
            signal.addEventListener('abort', onAbort, { once: true })
            cleanups.push(() => signal.removeEventListener('abort', onAbort))
        }
        this.entries.set(id, {
            method,
            bytes,
            resolve,
            reject,
            cleanup: () => cleanups.forEach(fn => fn()),
        })
    }

    settle(id: JsonRpcId, error?: Error, result?: unknown): void {
        const entry = this.entries.get(id)
        if (!entry) return
        this.entries.delete(id)
        entry.cleanup()
        if (error) entry.reject(error)
        else entry.resolve(result)
    }

    /** The caller gave up (timeout or abort): a late response is expected and ignored. */
    abandon(id: JsonRpcId, error: Error): void {
        if (!this.entries.has(id)) return
        this.abandoned.add(id)
        if (this.abandoned.size > ABANDONED_MEMORY) {
            const oldest = this.abandoned.values().next().value
            if (oldest !== undefined) this.abandoned.delete(oldest)
        }
        this.settle(id, error)
    }

    /** True once for an id that was abandoned, so its late answer is not an error. */
    forgetAbandoned(id: JsonRpcId): boolean {
        return this.abandoned.delete(id)
    }

    rejectAll(error: Error): void {
        for (const id of [...this.entries.keys()]) this.settle(id, error)
    }
}
