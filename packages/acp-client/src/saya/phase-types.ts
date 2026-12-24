/** The three places a model can be put to work. `side` is summaries, titles and compaction. */
export type PhaseRole = 'plan' | 'build' | 'side'
export const PHASE_ROLES: readonly PhaseRole[] = ['plan', 'build', 'side']

/** Roles beyond the three phases (version 2): a second opinion, and a stronger model for when stuck. */
export type ModelRole = PhaseRole | 'review' | 'escalate'
export const MODEL_ROLES: readonly ModelRole[] = [...PHASE_ROLES, 'review', 'escalate']

/** `[ai.review] auto`: whether a review follows a turn that changed files. */
export type ReviewAuto = 'off' | 'after_changes'
export const REVIEW_AUTO: readonly ReviewAuto[] = ['off', 'after_changes']

/** `[ai.escalation] when`: what happens when the model is stuck. */
export type EscalationWhen = 'off' | 'ask' | 'auto'
export const ESCALATION_WHEN: readonly EscalationWhen[] = ['off', 'ask', 'auto']

/** The two phases a session moves between. */
export type SessionPhase = 'plan' | 'build'

/** A named model profile (an `[[ai.endpoints]]` entry). Redacted: never key text. */
export interface ModelProfile {
    name: string
    provider: string
    model: string
    endpointHost?: string
    /** Sanitized: scheme, host, port and path only (no userinfo, query or fragment). */
    baseUrl?: string
    keyName?: string
    keyEnvVar?: string
    description?: string
    /** The config layer that declared it. */
    layer: string
    editable: boolean
    usable: boolean
    /** Why it cannot be used, redacted, one line. */
    problem?: string
}

export interface RoleBinding {
    profile: string
    layer: string
    editable: boolean
}

/** A setting the engine reports with the layer that set it. */
export interface SettingBinding<T> {
    value: T
    layer: string
    editable: boolean
}

export interface ProfilesInfo {
    profiles: ModelProfile[]
    roles: Partial<Record<ModelRole, RoleBinding>>
    /** Version 2: the ordered models tried when one is unavailable. */
    fallback?: { profiles: string[]; layer: string; editable: boolean }
    /** Version 2: `[ai.review] auto`. */
    reviewAuto?: SettingBinding<ReviewAuto>
    /** Version 2: `[ai.escalation] when`. */
    escalateWhen?: SettingBinding<EscalationWhen>
}

/** What a plan writes for one profile. `keyName` absent for a key provider: a variable is used. */
export interface ProfileUpsert {
    name: string
    provider: string
    model: string
    baseUrl?: string
    keyName?: string
    description?: string
}

export interface ProfileChanges {
    upsert?: ProfileUpsert[]
    remove?: string[]
}

/** `null` removes a role. `review`, `escalate` and `fallback` need a version 2 engine. */
export type RoleChanges = Partial<Record<ModelRole, string | null>> & {
    fallback?: string[] | null
}

/** The model one phase uses in a chat. */
export interface PhaseSlot {
    /** The profile in use; null: the main model. */
    profile: string | null
    provider: string
    model: string
    /** Set for this chat only; never written to the config. */
    overridden: boolean
}

export interface PhaseModels {
    active: SessionPhase
    plan: PhaseSlot
    build: PhaseSlot
    side?: PhaseSlot
    /** Version 2: the review model, when a role sets one. */
    review?: PhaseSlot
    /** Version 2: the stronger model this chat moved to. */
    escalated?: { profile: string | null; provider: string; model: string }
}

/** Why the model changed (version 2). Older engines send none: it is a phase switch. */
export type PhaseReason = 'fallback' | 'escalate' | 'review' | 'phase' | 'override'
export const PHASE_REASONS: readonly PhaseReason[] = [
    'fallback',
    'escalate',
    'review',
    'phase',
    'override',
]

/** `session_info_update._meta.saya.phaseModel`: a switch, or why one did not happen. */
export interface PhaseModelUpdate {
    phase: SessionPhase | 'review'
    reason?: PhaseReason
    profile: string | null
    provider: string
    model: string
    problem?: string
}
