import type { McpServer } from '@saya/acp-client'

/** What became of a chat's slow MCP servers since its last message. */
export interface ServerNews {
    /** Joined after the chat had begun. */
    ready: { name: string; tools: number }[]
    /** Did not answer in time. */
    late: string[]
}

const isLate = (s: McpServer | undefined) =>
    s?.status === 'failed' && s.timedOut === true && !s.needsSignIn

/** Only what changed is news: a server that stands as it did is not said again. */
export function serverNews(
    before: readonly McpServer[] | undefined,
    now: readonly McpServer[],
    news: ServerNews | undefined
): ServerNews | undefined {
    const was = (name: string) => before?.find(s => s.name === name)
    const ready = now.filter(
        s =>
            s.status === 'connected' &&
            !s.needsSignIn &&
            (was(s.name)?.status === 'starting' || news?.ready.some(r => r.name === s.name))
    )
    const late = now.filter(s => isLate(s) && (!isLate(was(s.name)) || news?.late.includes(s.name)))
    if (ready.length + late.length === 0) return undefined
    return {
        ready: ready.map(({ name, tools }) => ({ name, tools })),
        late: late.map(s => s.name),
    }
}

/** The engine gives servers a few seconds before the first answer: none is slow until then. */
const FIRST_LOOK = 6000
const AGAIN = 3000
/** Well past the longest start, so that asking always ends. */
const MOST = 60

/** The engine does not announce that a server is ready: it is asked again while one starts. */
export class ServerWatch {
    private readonly timers = new Map<string, ReturnType<typeof setTimeout>>()
    private readonly asked = new Map<string, number>()

    constructor(private readonly read: (sessionId: string) => Promise<void>) {}

    /** A chat's first message is on its way. */
    begun(sessionId: string): void {
        this.asked.delete(sessionId)
        this.later(sessionId, FIRST_LOOK)
    }

    /** How the chat's servers stand now. */
    saw(sessionId: string, servers: readonly McpServer[]): void {
        const times = this.asked.get(sessionId) ?? 0
        this.forget(sessionId)
        if (times >= MOST || !servers.some(s => s.status === 'starting')) return
        this.asked.set(sessionId, times + 1)
        this.later(sessionId, AGAIN)
    }

    stop(): void {
        for (const id of [...this.timers.keys()]) this.forget(id)
    }

    private forget(sessionId: string): void {
        clearTimeout(this.timers.get(sessionId))
        this.timers.delete(sessionId)
        this.asked.delete(sessionId)
    }

    private later(sessionId: string, ms: number): void {
        clearTimeout(this.timers.get(sessionId))
        this.timers.set(
            sessionId,
            setTimeout(() => {
                this.timers.delete(sessionId)
                void this.read(sessionId)
            }, ms)
        )
    }
}
