import { LimitError } from '../protocol/errors'
import type { Unsubscribe } from './types'

/** The most lines held before the first subscriber attaches. */
const MAX_HELD = 1024

/**
 * Fan-out for a transport's incoming side: line and close handlers, a bounded hold for
 * lines that arrive before anyone listens, and a close that fires exactly once.
 */
export class TransportBus {
    private readonly lineHandlers = new Set<(line: string) => void>()
    private readonly closeHandlers = new Set<(error?: Error) => void>()
    private held: string[] = []
    private closedWith: { error?: Error } | undefined

    get closed(): boolean {
        return this.closedWith !== undefined
    }

    emitLine(line: string): void {
        if (this.closed) return
        if (this.lineHandlers.size === 0) {
            if (this.held.length >= MAX_HELD) {
                this.emitClose(new LimitError('too many lines arrived before a listener attached'))
                return
            }
            this.held.push(line)
            return
        }
        for (const handler of [...this.lineHandlers]) handler(line)
    }

    emitClose(error?: Error): void {
        if (this.closedWith) return
        this.closedWith = error ? { error } : {}
        for (const handler of [...this.closeHandlers]) handler(error)
    }

    onLine(handler: (line: string) => void): Unsubscribe {
        this.lineHandlers.add(handler)
        const held = this.held
        this.held = []
        for (const line of held) handler(line)
        return () => {
            this.lineHandlers.delete(handler)
        }
    }

    onClose(handler: (error?: Error) => void): Unsubscribe {
        if (this.closedWith) {
            handler(this.closedWith.error)
            return () => undefined
        }
        this.closeHandlers.add(handler)
        return () => {
            this.closeHandlers.delete(handler)
        }
    }
}
