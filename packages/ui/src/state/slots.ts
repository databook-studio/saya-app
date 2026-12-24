import { RpcError } from '@saya/acp-client'

/** The most chats the engine keeps open at once. Its refusal is honoured too. */
export const MAX_OPEN = 4

export class ChatsBusyError extends Error {
    constructor() {
        super('Four chats are busy. Stop or finish one, then try again.')
    }
}

export const isSessionLimit = (error: unknown): boolean =>
    error instanceof RpcError && /too many open sessions/i.test(error.detail)

/** Which chats the engine holds open for this app, and how recently each was used. */
export class Slots {
    private readonly open = new Set<string>()
    /** Chats the app closed to make room: their transcript is kept, and they load again. */
    private readonly closed = new Set<string>()
    private readonly used = new Map<string, number>()
    private clock = 0
    private pending = 0

    touch(id: string): void {
        this.used.set(id, ++this.clock)
    }

    opened(id: string): void {
        this.closed.delete(id)
        this.open.add(id)
        this.touch(id)
    }

    evict(id: string): void {
        this.open.delete(id)
        this.closed.add(id)
    }

    forget(id: string): void {
        this.open.delete(id)
        this.closed.delete(id)
        this.used.delete(id)
    }

    wasEvicted(id: string): boolean {
        return this.closed.has(id)
    }

    /** Open chats, the one used longest ago first. */
    leastRecent(): string[] {
        return [...this.open].sort((a, b) => (this.used.get(a) ?? 0) - (this.used.get(b) ?? 0))
    }

    /**
     * Runs a request that opens a session. An idle chat is closed first when the engine is
     * full; its refusal for being full closes one more and tries once again.
     */
    async with<T>(closeOne: () => Promise<boolean>, open: () => Promise<T>): Promise<T> {
        this.pending += 1
        try {
            while (this.open.size + this.pending > MAX_OPEN) if (!(await closeOne())) break
            try {
                return await open()
            } catch (error) {
                if (!isSessionLimit(error)) throw error
                if (!(await closeOne())) throw new ChatsBusyError()
                return await open().catch(again => {
                    throw isSessionLimit(again) ? new ChatsBusyError() : again
                })
            }
        } finally {
            this.pending -= 1
        }
    }
}
