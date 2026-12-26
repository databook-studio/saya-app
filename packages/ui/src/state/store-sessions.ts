import { RpcError, type SessionPage, type SessionSummary } from '@saya/acp-client'
import { errorMessage, isEngineFailure } from './engine-status'
import { StoreTurns } from './store-turns'

/** Pages one read may take: far past any real history, and an end to a cursor that loops. */
const MAX_PAGES = 400

export type DeleteOutcome = 'deleted' | 'running' | 'unappliedChanges' | 'unfinished' | 'failed'

const NOT_DELETED = 'This chat was not deleted, and nothing in it was lost.'
/** What the engine refused, in its terms: it gives a reason, not a cause. */
const REFUSED_STILL = {
    running: 'The engine still says something is running in it.',
    unappliedChanges: 'The engine still reports changes that were not applied.',
}
const UNFINISHED =
    'Deleting this chat is not finished. It stays in the list and its folder is kept. ' +
    'Delete it again to finish.'

const reasonOf = (error: unknown): DeleteOutcome => {
    const reason = error instanceof RpcError ? (error.data as { reason?: unknown })?.reason : ''
    if (reason === 'pending') return 'unfinished'
    return reason === 'running' || reason === 'unappliedChanges' ? reason : 'failed'
}

const unique = (items: readonly SessionSummary[]) => [
    ...new Map(items.map(item => [item.sessionId, item])).values(),
]

/** The engine's saved chats: read a page at a time, and deleted for good. */
export abstract class StoreSessions extends StoreTurns {
    private older: Promise<void> | undefined
    /** Chats whose delete did not finish: the engine stops listing them, the app does not. */
    private readonly unfinished = new Map<string, SessionSummary>()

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
            const read = deeper ? unique([...page.sessions, ...before.items]) : page.sessions
            const items = unique([...read, ...this.unfinished.values()])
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
        const helpers = this.helpersOf(sessionId)
        const active = this.snapshot.activeId
        const wasActive = active === sessionId || helpers.includes(active ?? '')
        const listed = this.listed(sessionId)
        // The engine will not delete a working chat, forced or not: closing it stops the work.
        if (force && !(await this.closeSession(sessionId))) {
            this.patch({ notice: `${NOT_DELETED} ${this.snapshot.notice ?? ''}`.trim() })
            return 'failed'
        }
        let outcome: DeleteOutcome
        try {
            const done = await this.client.deleteSession(sessionId, { force })
            outcome = done.unfinished ? 'unfinished' : 'deleted'
        } catch (error) {
            outcome = reasonOf(error)
            if (outcome === 'failed') {
                this.noteFailure(error)
                if (!isEngineFailure(error))
                    this.patch({ notice: `This chat was not deleted. ${errorMessage(error)}` })
                return outcome
            }
            if (force && (outcome === 'running' || outcome === 'unappliedChanges')) {
                this.patch({ notice: `${NOT_DELETED} ${REFUSED_STILL[outcome]}` })
                return 'failed'
            }
            if (outcome !== 'unfinished') return outcome
        }
        if (outcome === 'unfinished') {
            // The engine closed it first: leave the chat in view, keep its row.
            if (listed) this.unfinished.set(sessionId, listed)
            if (wasActive) this.newChat()
            if (this.snapshot.sessions[sessionId]) this.forget(sessionId)
            this.patch({ notice: UNFINISHED })
            return outcome
        }
        this.unfinished.delete(sessionId)
        // Its helpers' records went with it.
        const gone = [sessionId, ...helpers]
        for (const id of gone) this.gone.add(id)
        const { list, children } = this.snapshot
        // Deleting the chat in view leaves an empty one, not whichever chat is next.
        if (wasActive) this.newChat()
        for (const id of gone) if (this.snapshot.sessions[id]) this.forget(id)
        this.patch({
            children: Object.fromEntries(
                Object.entries(children).filter(([id]) => !gone.includes(id))
            ),
        })
        if (list.status === 'ready')
            this.patch({
                list: { ...list, items: list.items.filter(i => !gone.includes(i.sessionId)) },
            })
        return 'deleted'
    }

    /** The helpers a chat started, as the engine announced or lists them. */
    private helpersOf(sessionId: string): string[] {
        const { list, children } = this.snapshot
        const recorded = list.status === 'ready' ? list.items : []
        return [
            ...Object.values(children)
                .filter(child => child.parentId === sessionId)
                .map(child => child.id),
            ...recorded.filter(i => i.parentSessionId === sessionId).map(i => i.sessionId),
        ]
    }

    private listed(sessionId: string): SessionSummary | undefined {
        const { list } = this.snapshot
        return list.status === 'ready' ? list.items.find(i => i.sessionId === sessionId) : undefined
    }

    /** Ends a live chat in the engine and drops it here. False when the engine refused. */
    abstract closeSession(sessionId: string): Promise<boolean>

    /** Leaves the open chat for an empty one. */
    abstract newChat(): void
}
