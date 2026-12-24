import { TransportBus } from './bus'
import type { Transport, Unsubscribe } from './types'

/** One end of an in-memory pair. Lines sent on one end arrive on the other, asynchronously. */
class MemoryEnd implements Transport {
    readonly bus = new TransportBus()
    peer!: MemoryEnd
    /** Every line this end sent, in order. */
    readonly sent: string[] = []

    send(line: string): void {
        if (this.bus.closed) throw new Error('memory transport is closed')
        this.sent.push(line)
        const peer = this.peer
        queueMicrotask(() => peer.bus.emitLine(line))
    }

    onLine(handler: (line: string) => void): Unsubscribe {
        return this.bus.onLine(handler)
    }

    onClose(handler: (error?: Error) => void): Unsubscribe {
        return this.bus.onClose(handler)
    }

    close(): void {
        this.bus.emitClose()
        const peer = this.peer
        queueMicrotask(() => peer.bus.emitClose())
    }

    /** Ends this end with an error, as a crashed process would. */
    fail(error: Error): void {
        this.bus.emitClose(error)
    }
}

export interface MemoryPair {
    /** Give this one to AcpClient. */
    client: MemoryEnd
    /** The scripted agent side. */
    agent: MemoryEnd
}

export function createMemoryPair(): MemoryPair {
    const client = new MemoryEnd()
    const agent = new MemoryEnd()
    client.peer = agent
    agent.peer = client
    return { client, agent }
}

export type { MemoryEnd }
