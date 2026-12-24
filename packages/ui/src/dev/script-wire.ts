import type { MemoryEnd } from '@saya/acp-client'
import type { Frame, Turn } from './script-details'

/** One permission choice the scripted engine offers. */
export interface Choice {
    optionId: string
    name: string
    kind: string
}

/**
 * The agent end of the in-memory transport: writes frames, streams text, and asks the client
 * for something and waits for the answer (or for the turn to be cancelled).
 */
export class Wire {
    private nextRequest = 1
    private readonly answers = new Map<string | number, (result: unknown) => void>()

    constructor(
        private readonly end: MemoryEnd,
        readonly delay: number
    ) {}

    send(frame: Frame): void {
        this.end.send(JSON.stringify({ jsonrpc: '2.0', ...frame }))
    }

    update(sessionId: string, update: Frame): void {
        this.send({ method: 'session/update', params: { sessionId, update } })
    }

    pause(): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, this.delay))
    }

    /** The client answered a request this side made. */
    answered(id: string | number, result: unknown): void {
        this.answers.get(id)?.(result)
    }

    async stream(sessionId: string, text: string, turn: Turn): Promise<void> {
        // Four words at a time: a believable stream without a render per word.
        for (const piece of text.match(/(?:\S+\s*){1,4}/g) ?? []) {
            if (turn.cancelled) return
            this.update(sessionId, {
                sessionUpdate: 'agent_message_chunk',
                content: { type: 'text', text: piece },
            })
            await this.pause()
        }
    }

    /** A request to the client; undefined when the turn was cancelled before it was answered. */
    async request(method: string, params: Frame, turn: Turn): Promise<unknown> {
        // A cancel that arrived before the question was asked must not leave the turn waiting.
        if (turn.cancelled) return undefined
        const id = `srv-${this.nextRequest++}`
        const answered = new Promise<unknown>(resolve => {
            this.answers.set(id, resolve)
            turn.wake = () => resolve(undefined)
        })
        this.send({ id, method, params })
        const result = await answered
        this.answers.delete(id)
        return result
    }

    /** The option the person selected, or undefined when they declined or the turn was cancelled. */
    async permission(
        sessionId: string,
        toolCall: Frame,
        options: readonly Choice[],
        turn: Turn
    ): Promise<string | undefined> {
        const result = (await this.request(
            'session/request_permission',
            { sessionId, toolCall, options },
            turn
        )) as { outcome?: { outcome?: string; optionId?: string } } | undefined
        const outcome = result?.outcome
        return outcome?.outcome === 'selected' ? outcome.optionId : undefined
    }
}
