import { effortOption, modelOption, profileOption } from './modes'
import { StorePrefs } from './store-prefs'
import type { DraftSettings } from './types'

/** The draft settings of a chat that has no session yet, and how they reach its session. */
export abstract class StoreDraft extends StorePrefs {
    /** Keeps choices for the next new chat; nothing is sent until its first message. */
    setDraft(change: DraftSettings): void {
        this.patch({ draft: { ...this.snapshot.draft, ...change } })
    }

    protected clearDraft(): void {
        if (Object.keys(this.snapshot.draft).length > 0) this.patch({ draft: {} })
    }

    /**
     * Applies the draft to a session just created, in the order profile, model, effort, mode
     * (the model list follows the profile; the effort exists for some models). Stops at the first
     * choice the engine does not take and says which. The draft is spent either way.
     */
    protected async applyDraft(sessionId: string): Promise<boolean> {
        const draft = this.snapshot.draft
        this.clearDraft()
        const same = (find: typeof modelOption, value: string) =>
            find(this.snapshot.sessions[sessionId]?.configOptions ?? [])?.currentValue === value
        const steps: [string, string | undefined, () => boolean, () => Promise<boolean>][] = [
            [
                'profile',
                draft.profile,
                () => same(profileOption, draft.profile ?? ''),
                () => this.applySelect(profileOption, draft.profile!, sessionId),
            ],
            [
                'model',
                draft.model,
                () => same(modelOption, draft.model ?? ''),
                () => this.applySelect(modelOption, draft.model!, sessionId),
            ],
            [
                'effort',
                draft.effort,
                () => same(effortOption, draft.effort ?? ''),
                () => this.applySelect(effortOption, draft.effort!, sessionId),
            ],
            [
                'mode',
                draft.mode,
                () => this.snapshot.sessions[sessionId]?.modes?.currentModeId === draft.mode,
                () => this.applyMode(draft.mode!, sessionId),
            ],
        ]
        for (const [name, value, unchanged, apply] of steps) {
            if (value === undefined || unchanged()) continue
            if (!(await apply())) {
                // A refusal already put the engine's words in the notice; keep them.
                if (!this.snapshot.notice)
                    this.patch({ notice: `The engine does not offer ${name} ${value}.` })
                return false
            }
        }
        return true
    }
}
