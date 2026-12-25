import { RpcError, type SessionPage, type SessionSummary } from '@saya/acp-client'
import { errorMessage } from './engine-status'
import { StoreTurns } from './store-turns'

/** Pages one read may take: far past any real history, and an end to a cursor that loops. */
const MAX_PAGES = 400

export type DeleteOutcome = 'deleted' | 'running' | 'unappliedChanges' | 'failed'

const reasonOf = (error: unknown): DeleteOutcome => {
    const reason = error instanceof RpcError ? (error.data as { reason?: unknown })?.reason : ''
    return reason === 'running' || reason === 'unappliedChanges' ? reason : 'failed'
}

const unique = (items: readonly SessionSummary[]) => [
    ...new Map(items.map(item => [item.sessionId, item])).values(),
]

/** The engine's saved chats: read a page at a time, and deleted for good. */
export abstract class StoreSessions extends StoreTurns {
    private older: Promise<void> | undefined

    /** The newest page again; what was read beyond it stays. */
    async refreshList(): Promise<void> {
        if (!this.snapshot.features.list)
            return this.patch({ list: { status: 'ready', items: [] } })
        if (this.snapshot.list.status !== 'ready') this.patch({ list: { status: 'loading' } })
        try {
            // Every folder's sessions: the sidebar groups them by working folder.
            const page = await this.client.sessionPage()
            const before = this.snapshot.list
            const deeper = before.status === 'ready' && before.deeper && page.nextCursor
            const items = deeper ? unique([...page.sessions, ...before.items]) : page.sessions
            const nextCursor = deeper ? before.nextCursor : page.nextCursor
            this.patch({
                list: {
                    status: 'ready',
                    items,
                    ...(nextCursor ? { nextCursor } : {}),
                    ...(deeper ? { deeper: true } : {}),
                },
            })
            this.book.recorded(new Set(items.map(item => item.sessionId)))
        } catch (error) {
            this.patch({ list: { status: 'error', message: errorMessage(error) } })
            this.noteFailure(error)
        }
    }

    /** One more page of older chats. Calls while one is being read share it. */
    loadOlder(): Promise<void> {
        this.older ??= this.readOlder(1).finally(() => (this.older = undefined))
        return this.older
    }

    /** Every older chat, for a search or the archived list. */
    async loadEveryChat(): Promise<void> {
        await this.older
        this.older ??= this.readOlder(MAX_PAGES).finally(() => (this.older = undefined))
        await this.older
    }

    /** Reads up to `pages` more and shows them together: a repaint per page would stall. */
    private async readOlder(pages: number): Promise<void> {
        const { list } = this.snapshot
        if (list.status !== 'ready' || !list.nextCursor) return
        const found: SessionSummary[] = []
        const seen = new Set<string>()
        let cursor: string | undefined = list.nextCursor
        try {
            while (cursor && !seen.has(cursor) && seen.size < pages) {
                seen.add(cursor)
                const page: SessionPage = await this.client.sessionPage({ cursor })
                found.push(...page.sessions)
                cursor = page.nextCursor
            }
        } catch (error) {
            this.patch({ notice: `Older chats could not be read. ${errorMessage(error)}` })
            this.noteFailure(error)
        }
        const now = this.snapshot.list
        if (now.status !== 'ready') return
        const items = unique([...now.items, ...found])
        const next = cursor ? { nextCursor: cursor } : {}
        this.patch({ list: { status: 'ready', items, deeper: true, ...next } })
    }

    /** All of one folder's recorded chats. Rejects rather than answer with only some. */
    async chatsIn(cwd: string): Promise<SessionSummary[]> {
        const all: SessionSummary[] = []
        const seen = new Set<string>()
        let cursor: string | undefined
        for (let page = 0; page < MAX_PAGES; page += 1) {
            const read = await this.client.sessionPage({ cwd, ...(cursor ? { cursor } : {}) })
            all.push(...read.sessions)
            cursor = read.nextCursor
            if (!cursor) return all
            if (seen.has(cursor)) break
            seen.add(cursor)
        }
        throw new Error('the list of chats did not end')
    }

    /**
     * Deletes a saved chat in the engine, and only when it has, drops it here. `force` stops
     * what is running and gives up changes not applied.
     */
    async deleteSession(sessionId: string, force = false): Promise<DeleteOutcome> {
        const wasActive = this.snapshot.activeId === sessionId
        // The engine will not delete a working chat, forced or not: closing it stops the work.
        if (force && !(await this.closeSession(sessionId))) return 'failed'
        try {
            await this.client.deleteSession(sessionId, { force })
        } catch (error) {
            const reason = reasonOf(error)
            if (reason === 'failed') this.fail(error)
            if (force && reason === 'running') {
                const where = 'It is open somewhere else: close it there, then delete it.'
                this.patch({ notice: `This chat is still working. ${where}` })
                return 'failed'
            }
            return reason
        }
        this.gone.add(sessionId)
        const { list } = this.snapshot
        // Deleting the chat in view leaves an empty one, not whichever chat is next.
        if (wasActive) this.newChat()
        if (this.snapshot.sessions[sessionId]) this.forget(sessionId)
        if (list.status === 'ready')
            this.patch({
                list: { ...list, items: list.items.filter(i => i.sessionId !== sessionId) },
            })
        return 'deleted'
    }

    /** Ends a live chat in the engine and drops it here. False when the engine refused. */
    abstract closeSession(sessionId: string): Promise<boolean>

    /** Leaves the open chat for an empty one. */
    abstract newChat(): void
}
