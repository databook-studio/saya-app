import { TransportBus } from '../../src/transport/bus'
import type { Transport, Unsubscribe } from '../../src/transport/types'
import { concretize, diff } from './placeholders'

export interface Entry {
    dir: 'client' | 'agent'
    frame: Record<string, unknown>
}

/**
 * Plays one transcript. The agent's frames are emitted in order whenever the next recorded
 * frame is the agent's; every frame the client sends must equal the next recorded client
 * frame. A difference is recorded, and the client's send fails so the run stops there.
 */
export class ScriptedTransport implements Transport {
    private readonly bus = new TransportBus()
    private position = 0
    private waiters: Array<{ at: number; resolve: () => void }> = []
    readonly mismatches: string[] = []
    /** Recorded request id -> the id the client chose. */
    private readonly ids = new Map<unknown, unknown>()

    constructor(private readonly entries: readonly Entry[]) {}

    get index(): number {
        return this.position
    }

    get done(): boolean {
        return this.position >= this.entries.length
    }

    /** Emit the agent frames that open the transcript (none for a client-first one). */
    start(): void {
        this.flushAgent()
    }

    /** The recorded client response the host's handler should reproduce, if one is next. */
    nextClientResponse(): Record<string, unknown> | undefined {
        const next = this.entries[this.position]
        const frame = next?.frame
        return next?.dir === 'client' && frame && !('method' in frame) ? frame : undefined
    }

    reached(at: number): Promise<void> {
        if (this.position >= at || this.mismatches.length > 0) return Promise.resolve()
        return new Promise(resolve => this.waiters.push({ at, resolve }))
    }

    send(line: string): void {
        const entry = this.entries[this.position]
        const actual: unknown = JSON.parse(line)
        const problem =
            entry?.dir !== 'client'
                ? `client sent a frame at position ${this.position} where the transcript has ${entry ? 'an agent frame' : 'nothing'}: ${line}`
                : this.compare(entry.frame, actual)
        if (problem) {
            const message = `frame ${this.position}: ${problem}`
            this.mismatches.push(message)
            // Release anything waiting for a frame that will now never come.
            this.waiters.splice(0).forEach(w => w.resolve())
            throw new Error(message)
        }
        this.advance()
        this.flushAgent()
    }

    /**
     * A client request's id is the client's own counter, not part of the contract: the
     * recorder's host used others (c5 shows 70). Compare without it, remember the pairing, and
     * answer the request under the id the client really used.
     */
    private compare(recorded: Record<string, unknown>, actual: unknown): string | undefined {
        const live = actual as Record<string, unknown>
        if (!('method' in recorded) || !('id' in recorded) || typeof live !== 'object' || !live) {
            return diff(recorded, actual)
        }
        // The recorder writes `result: null` on request frames; a request has no result member.
        const { id: recordedId, result: _recorded, ...rest } = recorded
        const { id: actualId, ...liveRest } = live
        this.ids.set(recordedId, actualId)
        return diff(rest, withoutEmptyCapabilities(rest, liveRest))
    }

    private asHeard(frame: Record<string, unknown>): unknown {
        const heard = concretize(frame) as Record<string, unknown>
        if ('method' in frame || !this.ids.has(frame.id)) return heard
        return { ...heard, id: this.ids.get(frame.id) }
    }

    onLine(handler: (line: string) => void): Unsubscribe {
        return this.bus.onLine(handler)
    }

    onClose(handler: (error?: Error) => void): Unsubscribe {
        return this.bus.onClose(handler)
    }

    close(): void {
        this.bus.emitClose()
    }

    private advance(): void {
        this.position += 1
        const ready = this.waiters.filter(w => this.position >= w.at)
        this.waiters = this.waiters.filter(w => this.position < w.at)
        ready.forEach(w => w.resolve())
    }

    private flushAgent(): void {
        const entry = this.entries[this.position]
        if (entry?.dir !== 'agent') return
        const line = JSON.stringify(this.asHeard(entry.frame))
        this.advance()
        queueMicrotask(() => {
            this.bus.emitLine(line)
            this.flushAgent()
        })
    }
}

/**
 * The engine's own recorder sent a bare `initialize` (no `clientCapabilities`), and ACP treats an
 * absent block as an empty one. A client that sends `{}` where the recording left it out said the
 * same thing, so that one difference is not a mismatch.
 */
function withoutEmptyCapabilities(
    recorded: Record<string, unknown>,
    live: Record<string, unknown>
): Record<string, unknown> {
    if (recorded.method !== 'initialize' || live.method !== 'initialize') return live
    const recordedParams = recorded.params as Record<string, unknown> | undefined
    const liveParams = live.params as Record<string, unknown> | undefined
    if (!recordedParams || !liveParams || 'clientCapabilities' in recordedParams) return live
    const caps = liveParams.clientCapabilities
    if (typeof caps !== 'object' || caps === null || Object.keys(caps).length > 0) return live
    const { clientCapabilities: _empty, ...params } = liveParams
    return { ...live, params }
}
