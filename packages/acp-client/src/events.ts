import { LimitError } from './protocol/errors'
import type { SessionUpdate } from './protocol/updates'

/**
 * What the client surfaces, in arrival order and unfiltered. Unknown notifications and
 * malformed input are events too, so nothing the engine sends is silently dropped.
 */
export type AcpEvent =
    | { type: 'session_update'; sessionId: string; update: SessionUpdate }
    | { type: 'notification'; method: string; params: unknown }
    | { type: 'protocol_error'; error: Error }

export interface EventFilter {
    sessionId?: string
}

export const matchesFilter = (event: AcpEvent, filter: EventFilter): boolean =>
    filter.sessionId === undefined ||
    (event.type === 'session_update' && event.sessionId === filter.sessionId)

type Waiter = {
    resolve: (result: IteratorResult<AcpEvent>) => void
    reject: (error: Error) => void
}

/**
 * One subscriber's bounded queue. If a consumer falls more than `capacity` events behind,
 * the stream ends with a LimitError after the queued events are read, rather than dropping
 * events silently.
 */
export class EventQueue implements AsyncIterableIterator<AcpEvent> {
    private readonly items: AcpEvent[] = []
    private waiter: Waiter | undefined
    private ended = false
    private endError: Error | undefined

    constructor(
        private readonly capacity: number,
        private readonly onDone: () => void
    ) {}

    [Symbol.asyncIterator](): this {
        return this
    }

    push(event: AcpEvent): void {
        if (this.ended) return
        if (this.waiter) {
            const { resolve } = this.waiter
            this.waiter = undefined
            resolve({ value: event, done: false })
            return
        }
        if (this.items.length >= this.capacity) {
            this.end(new LimitError(`event consumer is more than ${this.capacity} events behind`))
            return
        }
        this.items.push(event)
    }

    end(error?: Error): void {
        if (this.ended) return
        this.ended = true
        this.endError = error
        this.onDone()
        if (this.waiter && this.items.length === 0) {
            const waiter = this.waiter
            this.waiter = undefined
            if (error) waiter.reject(error)
            else waiter.resolve({ value: undefined, done: true })
        }
    }

    next(): Promise<IteratorResult<AcpEvent>> {
        const item = this.items.shift()
        if (item) return Promise.resolve({ value: item, done: false })
        if (this.ended) {
            const error = this.endError
            this.endError = undefined
            return error ? Promise.reject(error) : Promise.resolve({ value: undefined, done: true })
        }
        return new Promise((resolve, reject) => {
            this.waiter = { resolve, reject }
        })
    }

    return(): Promise<IteratorResult<AcpEvent>> {
        this.end()
        this.items.length = 0
        return Promise.resolve({ value: undefined, done: true })
    }
}
