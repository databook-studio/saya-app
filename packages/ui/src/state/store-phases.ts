import { RpcError, type PhaseRole, type ProfilesInfo } from '@saya/acp-client'
import { errorMessage } from './engine-status'
import { StoreDraft } from './store-draft'

/** What a new chat starts from, as far as the engine says. */
export interface DraftBase {
    info?: ProfilesInfo
    provider?: string
    model?: string
}

/** The per-chat model of each phase: reading it, and overriding it for this chat only. */
export abstract class StorePhases extends StoreDraft {
    /** The chat's phase models. Absent engine support: nothing is asked. */
    async loadPhases(sessionId?: string): Promise<void> {
        const view = this.target(sessionId)
        if (!view || !this.snapshot.features.phaseModels) return
        try {
            const phases = await this.client.saya.phaseModels(view.sessionId)
            this.dispatch(view.sessionId, { type: 'phases', phases })
        } catch {
            // A display aid: the chips simply stay away when the engine cannot say.
        }
    }

    /**
     * An override for one phase of this chat (`null`: the configured role again). Nothing is
     * written to the config. The engine refuses while a turn runs or for an unusable profile;
     * its reason is shown and the phases stay as they were.
     */
    async setPhaseModel(
        phase: PhaseRole,
        profile: string | null,
        sessionId?: string
    ): Promise<void> {
        const view = this.target(sessionId)
        if (!view || !this.snapshot.features.phaseModels) return
        try {
            const phases = await this.client.saya.setPhaseModel(view.sessionId, phase, profile)
            this.dispatch(view.sessionId, { type: 'phases', phases })
        } catch (error) {
            this.fail(error)
        }
    }

    /** The engine's profiles and its default provider and model, for a chat with no session yet. */
    async draftBase(): Promise<DraftBase> {
        const info = await this.phaseInfo()
        const setup = this.client.saya.setup
        if (setup.version < 2) return info ? { info } : {}
        try {
            const status = await setup.status()
            return {
                ...(info ? { info } : {}),
                ...(status.provider ? { provider: status.provider } : {}),
                ...(status.model ? { model: status.model } : {}),
            }
        } catch {
            return info ? { info } : {}
        }
    }

    /** The profiles and roles the engine has; absent when it has none to give. */
    async phaseInfo(): Promise<ProfilesInfo | undefined> {
        if (!this.snapshot.features.phaseModels) return undefined
        try {
            return await this.client.saya.setup.profiles()
        } catch {
            return undefined
        }
    }

    /**
     * Runs a review on the review model (read-only, as `/review`). The chat shows a running turn
     * until the engine says it ended. When the engine refuses with a reason it gives (no folder,
     * not a git repository), that sentence goes in the transcript and comes back, so the caller can
     * keep the action off. Any other failure is an error notice.
     */
    async review(sessionId?: string): Promise<string | undefined> {
        const view = this.target(sessionId)
        if (!view || !this.snapshot.features.reviewEscalate || view.turn.status !== 'idle') return
        const id = view.sessionId
        this.dispatch(id, { type: 'review_started' })
        try {
            const { stopReason } = await this.client.saya.review(id)
            const cancelled = stopReason === 'cancelled'
            this.dispatch(id, {
                type: 'prompt_done',
                stopReason: cancelled ? 'cancelled' : 'end_turn',
            })
            this.finished(id, cancelled ? 'stopped' : 'done')
        } catch (error) {
            this.dispatch(id, { type: 'review_stopped' })
            this.noteFailure(error)
            if (error instanceof RpcError && error.code === -32002) {
                this.dispatch(id, { type: 'notice', level: 'info', text: error.detail })
                return error.detail
            }
            this.dispatch(id, { type: 'notice', level: 'error', text: reason(error) })
        }
        return undefined
    }

    /** Moves this chat to the stronger model now. The engine's refusal is shown in the transcript. */
    async escalate(sessionId?: string): Promise<void> {
        const view = this.target(sessionId)
        if (!view || !this.snapshot.features.reviewEscalate) return
        try {
            await this.client.saya.escalate(view.sessionId)
            await this.loadPhases(view.sessionId)
        } catch (error) {
            this.noteFailure(error)
            this.dispatch(view.sessionId, { type: 'notice', level: 'error', text: reason(error) })
        }
    }
}

/** The engine's own sentence when it gave one. */
const reason = (error: unknown): string =>
    error instanceof RpcError ? error.detail : errorMessage(error)
