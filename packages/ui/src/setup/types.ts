import type {
    ProviderPreset,
    SetupCheck,
    SetupCheckRequest,
    SetupLocal,
    SetupModels,
    SetupModelsRequest,
    SetupPlan,
    SetupPlanRequest,
    SetupProbe,
    SetupSettings,
    SetupStatus,
    ProfilesInfo,
} from '@saya/acp-client'

/** What the flow asks the engine. `client.saya.setup` satisfies it. */
export interface SetupApi {
    status(): Promise<SetupStatus>
    providers(): Promise<ProviderPreset[]>
    plan(request: SetupPlanRequest): Promise<SetupPlan>
    apply(planId: string): Promise<{ written: string[] }>
    probe(): Promise<SetupProbe>
    /** Setup version the engine advertised; absent or 1: the four methods below are missing. */
    readonly version?: number
    models?(request: SetupModelsRequest): Promise<SetupModels>
    local?(hosts?: string[]): Promise<SetupLocal>
    check?(request: SetupCheckRequest): Promise<SetupCheck>
    settings?(): Promise<SetupSettings>
    /** The engine advertised model profiles and per-phase roles. */
    readonly phaseModels?: boolean
    /** Phase models version 2: a review model, fallback models and escalation. */
    readonly reviewEscalate?: boolean
    profiles?(): Promise<ProfilesInfo>
}

/** The v2 methods, present together or not at all. */
export type SetupApiV2 = SetupApi &
    Required<Pick<SetupApi, 'models' | 'local' | 'check' | 'settings'>>

export const isV2 = (api: SetupApi): api is SetupApiV2 =>
    (api.version ?? 1) >= 2 && !!api.models && !!api.local && !!api.check && !!api.settings

/**
 * Where a provider key goes: the host's own key storage. The key is handed over once and the
 * page keeps no copy; nothing here returns it.
 */
export interface ProviderKeys {
    store(name: string, key: string): Promise<void>
    remove(name: string): Promise<void>
    /** Opens the provider's own page for creating a key. The host decides the address. */
    openKeyPage?(providerId: string): Promise<void>
}

/** Where a first-run gate stands. Kept by the app, because the engine restarts in the middle. */
export type GatePhase = 'auto' | 'editing' | 'testing' | 'dismissed'

/** An engine that offers named model profiles and roles (and can plan their change). */
export type SetupApiPhased = SetupApi & Required<Pick<SetupApi, 'profiles'>>

export const isPhased = (api: SetupApi): api is SetupApiPhased =>
    api.phaseModels === true && !!api.profiles
