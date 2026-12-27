import { LIMIT_KINDS, type SpendingReport } from '@saya/acp-client'
import { stillTrue, withoutNote } from '../spending/notes'
import { StoreSlots } from './store-slots'

/** What the chats cost: read from the engine, which alone counts and stops. */
export abstract class StoreSpending extends StoreSlots {
    /** What this chat, today and this month cost. Rejects when the engine cannot say. */
    readSpending(sessionId?: string): Promise<SpendingReport> {
        return this.client.saya.spending(sessionId)
    }

    dismissSpending(sessionId: string, key: string): void {
        this.patch({ spending: withoutNote(this.snapshot.spending ?? {}, sessionId, key) })
    }

    /**
     * An engine that does not name what stopped a worker only says that it failed. It does say
     * whether a limit is reached at that moment, and then no worker can go on.
     */
    protected override workerFailed(id: string): void {
        const child = this.snapshot.children[id]
        if (!child || child.stopped || !this.snapshot.features.spending) return
        void this.readSpending(child.parentId).then(
            ({ limits }) => {
                const limit = LIMIT_KINDS.find(kind => limits[kind].state === 'reached')
                const now = this.snapshot.children[id]
                if (limit && now)
                    this.patch({ children: { ...this.snapshot.children, [id]: { ...now, limit } } })
            },
            () => undefined
        )
    }

    /** Takes away the lines that no longer hold, in one chat or in every one. */
    async refreshSpending(only?: string): Promise<void> {
        const chats = Object.entries(this.snapshot.spending ?? {})
            .filter(([id, notes]) => notes.length > 0 && (only === undefined || id === only))
            .map(([id]) => id)
        await Promise.all(
            chats.map(async id => {
                const report = await this.readSpending(id).catch(() => undefined)
                const notes = this.snapshot.spending
                if (report && notes?.[id])
                    this.patch({ spending: { ...notes, [id]: stillTrue(notes[id], report) } })
            })
        )
    }
}
