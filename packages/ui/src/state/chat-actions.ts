import type {
    PhaseRole,
    ProfilesInfo,
    PromptBlock,
    RewindResult,
    RewindScope,
    SetupModels,
    SpendingReport,
} from '@saya/acp-client'
import type { Outbox } from './outbox'
import type { SayaStore } from './store'
import type { DraftSettings, ImageAttachment } from './types'
import type { DraftBase } from './store-phases'

/** What a composer does to the chat it belongs to. The store satisfies it for the chat in view. */
export interface ChatActions {
    /** The message boxes and queues, shared by every composer of this client. */
    readonly outbox: Outbox
    send(
        text: string,
        images?: readonly ImageAttachment[],
        extra?: readonly PromptBlock[]
    ): Promise<boolean>
    cancel(): Promise<void>
    refreshDetails(): Promise<void>
    setMode(modeId: string): Promise<void>
    setModel(value: string): Promise<void>
    setEffort(value: string): Promise<void>
    /** A configured profile for this chat (the `profile` option). */
    setProfile(value: string): Promise<void>
    /** A model of another provider: switches the provider, then the model. */
    setProviderModel(provider: string, model: string): Promise<void>
    /** A provider's models with their facts; absent when the engine cannot say. */
    modelFacts(provider?: string): Promise<SetupModels | undefined>
    /** What a chat, today and this month cost, and the limits. */
    readSpending(sessionId?: string): Promise<SpendingReport>
    /** Keeps choices for a chat that has no session yet (nothing is sent until its first message). */
    setDraft(change: DraftSettings): void
    /** What a new chat starts from: the engine's profiles and its default provider and model. */
    draftBase(): Promise<DraftBase>
    /** Reads the chat's phase models from the engine (nothing when it has none). */
    loadPhases(): Promise<void>
    /** A per-chat override of one phase; `null` hands it back to the configured role. */
    setPhaseModel(phase: PhaseRole, profile: string | null): Promise<void>
    /** The engine's profiles and roles (absent when it has none to give). */
    phaseInfo(): Promise<ProfilesInfo | undefined>
    /** Runs a review on the review model. Resolves to the engine's sentence when it cannot run. */
    review(): Promise<string | undefined>
    /** Moves this chat to the stronger model now. */
    escalate(): Promise<void>
    /** Takes the chat back to the end of a message; a dry run only reports. Rejects with the engine's words. */
    rewind(messageId: string, scope: RewindScope, dryRun: boolean): Promise<RewindResult>
    /** A new chat from a message, titled after this one. False when it could not be made. */
    fork(messageId: string, parentTitle: string): Promise<boolean>
}

/** The same actions bound to one chat, so a second composer never touches the one in view. */
export function actionsFor(store: SayaStore, sessionId: string): ChatActions {
    return {
        outbox: store.outbox,
        send: (text, images, extra) => store.send(text, images, extra, sessionId),
        cancel: () => store.cancel(sessionId),
        refreshDetails: () => store.refreshDetails(sessionId),
        setMode: modeId => store.setMode(modeId, sessionId),
        setModel: value => store.setModel(value, sessionId),
        setEffort: value => store.setEffort(value, sessionId),
        setProfile: value => store.setProfile(value, sessionId),
        setProviderModel: (provider, model) => store.setProviderModel(provider, model, sessionId),
        modelFacts: provider => store.modelFacts(provider),
        readSpending: () => store.readSpending(sessionId),
        setDraft: change => store.setDraft(change),
        draftBase: () => store.draftBase(),
        loadPhases: () => store.loadPhases(sessionId),
        setPhaseModel: (phase, profile) => store.setPhaseModel(phase, profile, sessionId),
        phaseInfo: () => store.phaseInfo(),
        review: () => store.review(sessionId),
        escalate: () => store.escalate(sessionId),
        rewind: (messageId, scope, dryRun) => store.rewind(messageId, scope, dryRun, sessionId),
        fork: (messageId, parentTitle) => store.fork(messageId, parentTitle, sessionId),
    }
}
