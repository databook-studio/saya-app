import { EventQueue, matchesFilter, type AcpEvent, type EventFilter } from './events'
import type { Unsubscribe } from './transport/types'

/** Fans events out to synchronous listeners and to bounded async streams. */
export class EventHub {
    private readonly queues = new Set<EventQueue>()
    private readonly listeners = new Set<(event: AcpEvent) => void>()

    constructor(private readonly maxQueued: number) {}

    emit(event: AcpEvent): void {
        for (const listener of [...this.listeners]) listener(event)
    }

    listen(listener: (event: AcpEvent) => void): Unsubscribe {
        this.listeners.add(listener)
        return () => {
            this.listeners.delete(listener)
        }
    }

    /** A stream of events from now on; already ended when `closed`. */
    stream(filter: EventFilter, closed: boolean): AsyncIterableIterator<AcpEvent> {
        let off: Unsubscribe = () => undefined
        const queue = new EventQueue(this.maxQueued, () => {
            this.queues.delete(queue)
            off()
        })
        if (closed) queue.end()
        else {
            this.queues.add(queue)
            off = this.listen(event => {
                if (matchesFilter(event, filter)) queue.push(event)
            })
        }
        return queue
    }

    endAll(): void {
        for (const queue of [...this.queues]) queue.end()
    }
}
