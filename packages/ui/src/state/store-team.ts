import {
    RpcError,
    WORKER_STATUSES,
    type TeamApply,
    type TeamControlAction,
    type TeamReview,
    type WorkerStatus,
} from '@saya/acp-client'
import { withStatus, withWorker } from './team'
import { errorMessage } from './engine-status'
import { failPending, markSeen, withMessages, withPending } from './team-talk'
import { StorePhases } from './store-phases'

/** The team of a chat: what its workers report, and the person's words and controls to them. */
export abstract class StoreTeam extends StorePhases {
    private pendingSeq = 0

    /** Reads the chat's workers from the engine (version 2). A display aid: failures are quiet. */
    async refreshTeam(sessionId: string): Promise<void> {
        if ((this.snapshot.features.team?.version ?? 0) < 2) return
        void this.refreshMessages(sessionId)
        try {
            const workers = await this.client.saya.team.list(sessionId)
            const now = Date.now()
            let children = this.snapshot.children
            for (const w of workers) children = withWorker(children, sessionId, w, now)
            this.patch({ children })
        } catch {
            // The cards keep what the live updates showed.
        }
    }

    /** Reads the chat's newest messages and joins them with the ones that arrived live. */
    private async refreshMessages(sessionId: string): Promise<void> {
        try {
            const list = await this.client.saya.team.messages(sessionId)
            this.patch({ talk: withMessages(this.snapshot.talk, sessionId, list) })
        } catch {
            // The timeline keeps what the live updates showed.
        }
    }

    /** The timeline was looked at: its messages no longer count as unread. */
    markTeamSeen(sessionId: string): void {
        const talk = markSeen(this.snapshot.talk, sessionId)
        if (talk !== this.snapshot.talk) this.patch({ talk })
    }

    /**
     * The person writes to a worker. The message shows at once as pending and settles when the
     * engine reports it; a refusal stays with its sentence and reaches the caller to show in place.
     */
    async teamSend(sessionId: string, workerId: string, text: string): Promise<void> {
        const id = `pending-${++this.pendingSeq}`
        const pending = { id, to: workerId, text }
        this.patch({ talk: withPending(this.snapshot.talk, sessionId, pending) })
        try {
            await this.client.saya.team.send(sessionId, workerId, text)
        } catch (e) {
            this.patch({
                talk: failPending(
                    this.snapshot.talk,
                    sessionId,
                    id,
                    e instanceof RpcError ? e.detail : errorMessage(e)
                ),
            })
            throw e
        }
    }

    /** What a writing worker changed in its own checkout. The engine's refusal reaches the caller. */
    teamReview(sessionId: string, workerId: string, signal?: AbortSignal): Promise<TeamReview> {
        return this.client.saya.team.review(sessionId, workerId, signal)
    }

    /**
     * Applies a worker's changes to the folder. The engine asks for the person's approval first
     * (the normal approval card, labelled with the worker); its refusal reaches the caller.
     */
    async teamApply(sessionId: string, workerId: string): Promise<TeamApply> {
        const result = await this.client.saya.team.apply(sessionId, workerId)
        const prev = this.snapshot.children[workerId]
        if (result.applied && prev)
            this.patch({
                children: { ...this.snapshot.children, [workerId]: { ...prev, hasChanges: false } },
            })
        return result
    }

    /**
     * Pause, resume or stop a worker. The status the engine returns is shown at once, unless the
     * worker reported something newer while the call was out: the live update wins.
     */
    async teamControl(
        sessionId: string,
        workerId: string,
        action: TeamControlAction
    ): Promise<void> {
        const before = this.snapshot.children[workerId]?.seq
        const status = await this.client.saya.team.control(sessionId, workerId, action)
        const now = this.snapshot.children[workerId]
        if (!now || now.seq !== before) return
        if (!(WORKER_STATUSES as readonly string[]).includes(status)) return
        this.patch({
            children: withStatus(this.snapshot.children, workerId, status as WorkerStatus),
        })
    }
}
