import { brokerFor } from './approvals'
import { isFinished } from './children'
import type { DraftBook } from './draft-book'
import { effortOption, modelOption, profileOption, providerOption, selectableModes } from './modes'
import { questionsFor } from './questions'
import { Slots } from './slots'
import { StoreTeam } from './store-team'
import { routeOf } from './team'
import type { SessionView } from './types'

/**
 * The engine keeps few sessions open. This closes the least recently used chat that is idle
 * and safe to close (never deletes it), and gives a chat that loads again its settings back.
 */
export abstract class StoreSlots extends StoreTeam {
    protected readonly slots = new Slots()
    private closing: Promise<boolean> = Promise.resolve(false)

    abstract refreshList(): Promise<void>
    protected abstract get book(): DraftBook

    /** `open` runs with room made for it; `keep` is the chat being opened, if it has an id. */
    protected withSlot<T>(open: () => Promise<T>, keep?: string): Promise<T> {
        if (!this.snapshot.features.close) return open()
        return this.slots.with(() => this.closeOne(keep), open)
    }

    protected override forget(sessionId: string): void {
        this.slots.forget(sessionId)
        super.forget(sessionId)
    }

    /** One close at a time, so two opens never pick the same chat. */
    private closeOne(keep?: string): Promise<boolean> {
        const next = this.closing.catch(() => false).then(() => this.closeIdle(keep))
        this.closing = next
        return next
    }

    private async closeIdle(keep?: string): Promise<boolean> {
        let listed = false
        for (const id of this.slots.leastRecent()) {
            if (!this.isIdle(id, keep)) continue
            const empty = this.holdsNothing(id)
            if (!empty && !this.isRecorded(id)) {
                // It can only be read back once the engine lists it.
                if (!listed) await this.refreshList()
                listed = true
                if (!this.isRecorded(id)) continue
            }
            if (await this.hasRunningCommand(id)) continue
            if (!this.isIdle(id, keep)) continue
            try {
                await this.client.closeSession(id)
            } catch {
                continue
            }
            if (empty) this.forget(id)
            else this.slots.evict(id)
            return true
        }
        return false
    }

    private isIdle(id: string, keep: string | undefined): boolean {
        const view = this.snapshot.sessions[id]
        if (!view || id === keep || id === this.snapshot.activeId || id === this.alsoVisible)
            return false
        return this.isQuiet(id)
    }

    /** Nothing runs in it, waits for the person or is still to be sent. */
    protected isQuiet(id: string): boolean {
        const view = this.snapshot.sessions[id]
        if (!view) return false
        if (view.turn.status !== 'idle' || view.busy?.active || view.settingsPending) return false
        if (this.book.get(id).queue.length > 0) return false
        const children = this.snapshot.children
        if (Object.values(children).some(c => c.parentId === id && !isFinished(c.status)))
            return false
        const asked = brokerFor(this.client)
            .getSnapshot()
            .some(p => p.request.sessionId === id || routeOf(p.request, children) === id)
        return (
            !asked &&
            !questionsFor(this.client)
                .getSnapshot()
                .some(q => q.request.sessionId === id)
        )
    }

    private holdsNothing(id: string): boolean {
        const box = this.book.get(id)
        return (
            this.snapshot.sessions[id]!.items.length === 0 && !box.text && !box.attachments.length
        )
    }

    protected isRecorded(id: string): boolean {
        const { list } = this.snapshot
        return list.status === 'ready' && list.items.some(item => item.sessionId === id)
    }

    protected async hasRunningCommand(id: string): Promise<boolean> {
        if (!this.snapshot.features.jobs) return false
        try {
            const jobs = await this.client.saya.jobsList(id)
            return jobs.some(job => job.status === 'running')
        } catch {
            // It cannot say, so the chat stays open.
            return true
        }
    }

    /**
     * The engine loads a chat in `ask` with its own model: what the person had chosen is set
     * again. Bypass is never set again; they can choose it once more.
     */
    protected async restoreSettings(was: SessionView): Promise<void> {
        const id = was.sessionId
        for (const find of [profileOption, providerOption, modelOption, effortOption]) {
            const want = find(was.configOptions)?.currentValue
            const has = find(this.snapshot.sessions[id]?.configOptions ?? [])?.currentValue
            if (want !== undefined && want !== has) await this.applySelect(find, want, id)
        }
        const mode = was.modes?.currentModeId
        if (!mode || this.snapshot.sessions[id]?.modes?.currentModeId === mode) return
        if (selectableModes(was.modes, false).some(m => m.id === mode))
            await this.applyMode(mode, id)
    }
}
