import type { McpEntry, McpStatement, WebSearchChange, WebSearchStatus } from './mcp-types'
import type { SpendingChange } from './spending-types'
import type { EscalationWhen, ProfileChanges, ReviewAuto, RoleChanges } from './phase-types'

export type KeySource = 'env' | 'keyring' | 'file' | 'none'
export const KEY_SOURCES: readonly KeySource[] = ['env', 'keyring', 'file', 'none']

export type ProviderGroup = 'popular' | 'hosted' | 'local' | 'custom' | 'cloud'
export const PROVIDER_GROUPS: readonly ProviderGroup[] = [
    'popular',
    'hosted',
    'local',
    'custom',
    'cloud',
]
export type ProviderKind = 'key' | 'local' | 'compatible' | 'cloud'
export const PROVIDER_KINDS: readonly ProviderKind[] = ['key', 'local', 'compatible', 'cloud']

/** What the engine knows about its own setup. Redacted: never key text. */
export interface SetupStatus {
    configured: boolean
    provider?: string
    model?: string
    endpointHost?: string
    /** The saved address, when there is one: never its query or a password in it. */
    baseUrl?: string
    keySource: KeySource
    keyName?: string
    problems: string[]
    /** The configured search service. */
    webSearch?: WebSearchStatus
}

/** Which of a provider's credentials exist. Never the key. */
export interface ProviderConnection {
    /** It is the configured `[ai].provider`. */
    active: boolean
    /** The key store has an entry under the provider's key name. */
    keyStored: boolean
    /** The provider's environment variable is set and not empty. */
    envKey: boolean
}

export interface CloudField {
    key: string
    label: string
    required: boolean
    placeholder?: string
}

export interface ProviderPreset {
    id: string
    name: string
    needsBaseUrl: boolean
    defaultModel?: string
    models?: string[]
    keyEnvVar?: string
    /** Setup v2 members. Absent on a v1 engine. */
    group?: ProviderGroup
    kind?: ProviderKind
    defaultBaseUrl?: string
    keyOptional?: boolean
    connection?: ProviderConnection
    cloud?: { fields: CloudField[] }
}

export interface SetupPlanRequest {
    /** Optional (v2) when the plan only changes settings. */
    provider?: string
    model?: string
    baseUrl?: string
    /** Optional only for providers that need no key (a local model, a keyless gateway). */
    keyName?: string
    /** v2: allow-listed advanced settings; `null` removes one. */
    settings?: Record<string, string | number | boolean | null>
    /** v2: the answers to a cloud route's questions. */
    cloud?: Record<string, string>
    /** v3 (phase models): named model profiles to write or remove. */
    profiles?: ProfileChanges
    /** v3: which profile each role uses; `null` removes a role. */
    roles?: RoleChanges
    /** v3, engine version 2: whether a review follows a turn that changed files. */
    review?: { auto: ReviewAuto }
    /** v3, engine version 2: what happens when the model is stuck. */
    escalation?: { when: EscalationWhen }
    /** MCP servers to set or remove, where the engine offers it. */
    mcp?: McpEntry[]
    /** The search service to set or remove, where the engine offers it. */
    webSearch?: WebSearchChange
    /** Spending limits and prices, where the engine offers them. Only for the person's own act. */
    spending?: SpendingChange
}

/** One config key: `ai.provider`, `ai.model`, `ai.base_url` or `ai.api_key`. */
export interface SetupChange {
    path: string
    before?: string
    /** `null`: the key is removed. */
    after: string | null
}

/** What applying a plan did. */
export interface SetupApplied {
    written: string[]
    /** Servers removed, moved or no longer signed in to, whose sign-in went with that. */
    signInsForgotten?: string[]
    /** Those whose sign-in the key store would not delete. */
    signInsLeft?: string[]
}

export interface SetupPlan {
    planId: string
    /** The config file the change goes to. */
    file: string
    /** The file does not exist yet. */
    created: boolean
    changes: SetupChange[]
    /** What each server the plan sets would be. */
    mcp?: McpStatement[]
    /** Stored server keys nothing names once this is written. */
    keysNoLongerUsed?: string[]
}

export type CheckCode = 'ok' | 'auth' | 'model' | 'rate_limit' | 'network' | 'endpoint' | 'other'
export const CHECK_CODES: readonly CheckCode[] = [
    'ok',
    'auth',
    'model',
    'rate_limit',
    'network',
    'endpoint',
    'other',
]

export interface SetupProbe {
    ok: boolean
    message: string
    /** v2 engines classify a failure. */
    code?: CheckCode
}

export interface SetupCheckRequest {
    provider: string
    model: string
    baseUrl?: string
    keyName?: string
    cloud?: Record<string, string>
}

export interface SetupCheck {
    ok: boolean
    code: CheckCode
    message: string
}

/** USD per million tokens. */
export interface ModelPrice {
    input: number
    output: number
    cachedInput?: number
}

export interface ModelFacts {
    id: string
    contextWindow?: number
    maxOutput?: number
    images?: boolean
    tools?: boolean
    reasoning?: boolean
    price?: ModelPrice
    source: 'live' | 'catalogue'
    /** False: the provider says it writes no text. */
    chat?: false
}

export interface SetupModelsRequest {
    provider: string
    baseUrl?: string
    keyName?: string
    refresh?: boolean
}

export interface SetupModels {
    models: ModelFacts[]
    /** The list came from the provider just now, not from the built-in catalogue. */
    live: boolean
    /** RFC 3339. */
    fetchedAt?: string
    /** Why the live list is missing, redacted, one line. */
    message?: string
}

export interface LocalRuntime {
    id: string
    name: string
    baseUrl: string
    models: string[]
}

export interface SetupLocal {
    runtimes: LocalRuntime[]
    checkedAt?: string
}

export type SettingLayer = 'default' | 'user' | 'project' | 'env' | 'cli'
export const SETTING_LAYERS: readonly SettingLayer[] = ['default', 'user', 'project', 'env', 'cli']

export interface SettingValue {
    path: string
    value: unknown
    layer: SettingLayer
    /** Only when the winning layer is the default or the user's own file. */
    editable: boolean
}

/** The opt-in to a bypass mode in chats: where it is set, and whether the app may change it. */
export interface BypassSetting {
    value: boolean
    layer: SettingLayer
    editable: boolean
}

export interface SetupSettings {
    values: SettingValue[]
    /** Absent on an engine without the opt-in. */
    allowBypassInEditors?: BypassSetting
    /** `[memory] choices`: whether chats read and write `MEMORY.md`. */
    memoryChoices?: BypassSetting
}
