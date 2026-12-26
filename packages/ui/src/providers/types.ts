import type { ProviderPreset, SetupPlanRequest } from '@saya/acp-client'

/** What the person chose on the detail page: the input to the plan and the review. */
export interface Choice {
    provider: ProviderPreset
    model: string
    baseUrl?: string
    /** The key store entry the settings will name. Absent: no key, or one from the environment. */
    keyName?: string
    /** A cloud route's answers (v2): the route's whole answer, nothing else. */
    cloud?: Record<string, string>
    /** A name the person gave a custom endpoint. Shown in the app only; the engine never sees it. */
    label?: string
}

/** A detail page that starts with some fields filled in (a detected local runtime). */
export interface Prefill {
    baseUrl?: string
    model?: string
    /** What the person called it. */
    label?: string
    /** A cloud route's answers typed before the review. */
    cloud?: Record<string, string>
}

/** What a page opens with when the person comes back to it from the review. */
export const prefillOf = (choice: Choice): Prefill => ({
    model: choice.model,
    ...(choice.baseUrl ? { baseUrl: choice.baseUrl } : {}),
    ...(choice.label ? { label: choice.label } : {}),
    ...(choice.cloud ? { cloud: choice.cloud } : {}),
})

/** The change the choice asks the engine to plan. */
export const requestOf = (choice: Choice): SetupPlanRequest => ({
    provider: choice.provider.id,
    model: choice.model,
    ...(choice.baseUrl ? { baseUrl: choice.baseUrl } : {}),
    ...(choice.keyName ? { keyName: choice.keyName } : {}),
    ...(choice.cloud ? { cloud: choice.cloud } : {}),
})

/** Extra hosts to look for local runtimes on, kept in the app's own preferences. */
export interface LocalHosts {
    list: readonly string[]
    set(hosts: string[]): void
}

export const MAX_HOSTS = 4

/** What the provider page hands to the new-profile form: the provider and model it shows. */
export interface ProfileDraft {
    provider: string
    model: string
    baseUrl?: string
}
