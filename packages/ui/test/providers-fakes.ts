import { vi } from 'vitest'
import type { ProviderPreset, SettingValue } from '@saya/acp-client'
import type { SetupApi } from '../src/setup/types'

export const FAKE_KEY = 'fake-test-key-0000-not-real'

const connection = (over: Partial<NonNullable<ProviderPreset['connection']>> = {}) => ({
    active: false,
    keyStored: false,
    envKey: false,
    ...over,
})

/** A v2 catalogue: one of each group, with the connection states the badges show. */
export const CATALOGUE: ProviderPreset[] = [
    {
        id: 'openai',
        name: 'OpenAI',
        needsBaseUrl: false,
        defaultModel: 'gpt-x',
        keyEnvVar: 'OPENAI_API_KEY',
        group: 'popular',
        kind: 'key',
        defaultBaseUrl: 'https://api.openai.example/v1',
        keyOptional: false,
        connection: connection({ active: true, keyStored: true }),
    },
    {
        id: 'anthropic',
        name: 'Anthropic',
        needsBaseUrl: false,
        defaultModel: 'claude-x',
        keyEnvVar: 'ANTHROPIC_API_KEY',
        group: 'popular',
        kind: 'key',
        keyOptional: false,
        connection: connection({ envKey: true }),
    },
    {
        id: 'ollama',
        name: 'Ollama',
        needsBaseUrl: false,
        defaultModel: 'llama3',
        group: 'popular',
        kind: 'local',
        defaultBaseUrl: 'http://localhost:11434',
        keyOptional: true,
        connection: connection(),
    },
    {
        id: 'groq',
        name: 'Groq',
        needsBaseUrl: false,
        defaultModel: 'g-1',
        keyEnvVar: 'GROQ_API_KEY',
        group: 'hosted',
        kind: 'key',
        keyOptional: false,
        connection: connection({ keyStored: true }),
    },
    {
        id: 'mistral',
        name: 'Mistral',
        needsBaseUrl: false,
        defaultModel: 'mi-1',
        keyEnvVar: 'MISTRAL_API_KEY',
        group: 'hosted',
        kind: 'key',
        keyOptional: false,
        connection: connection(),
    },
    {
        id: 'openai_compatible',
        name: 'OpenAI-compatible endpoint',
        needsBaseUrl: true,
        group: 'custom',
        kind: 'compatible',
        keyOptional: true,
        connection: connection(),
    },
    {
        id: 'azure',
        name: 'Azure OpenAI',
        needsBaseUrl: true,
        defaultModel: 'my-deployment',
        keyEnvVar: 'AZURE_OPENAI_API_KEY',
        group: 'cloud',
        kind: 'cloud',
        keyOptional: true,
        connection: connection(),
        cloud: {
            fields: [
                {
                    key: 'baseUrl',
                    label: 'Endpoint',
                    placeholder: 'https://<resource>.openai.azure.com',
                    required: true,
                },
                {
                    key: 'api_version',
                    label: 'API version',
                    placeholder: '2024-10-21',
                    required: false,
                },
                {
                    key: 'auth',
                    label: 'Authentication (key, entra, aws or adc)',
                    placeholder: 'key',
                    required: false,
                },
                { key: 'tenant_id', label: 'Tenant id', required: false },
            ],
        },
    },
    {
        id: 'bedrock',
        name: 'Amazon Bedrock',
        needsBaseUrl: false,
        defaultModel: 'bedrock-model',
        keyEnvVar: 'AWS_BEARER_TOKEN_BEDROCK',
        group: 'cloud',
        kind: 'cloud',
        keyOptional: true,
        connection: connection(),
        cloud: {
            fields: [
                { key: 'region', label: 'AWS region', placeholder: 'us-east-1', required: true },
                {
                    key: 'auth',
                    label: 'Authentication (key, entra, aws or adc)',
                    placeholder: 'aws',
                    required: false,
                },
                { key: 'profile', label: 'Shared-credentials profile', required: false },
            ],
        },
    },
]

export const MODELS = {
    models: [
        {
            id: 'gpt-x',
            contextWindow: 128000,
            images: true,
            tools: true,
            reasoning: true,
            price: { input: 1.5, output: 6 },
            source: 'live' as const,
        },
        { id: 'gpt-y', contextWindow: 8000, source: 'live' as const },
    ],
    live: true,
    fetchedAt: new Date().toISOString(),
}

export const LOCAL = {
    runtimes: [
        {
            id: 'ollama',
            name: 'Ollama',
            baseUrl: 'http://localhost:11434',
            models: ['llama3', 'q'],
        },
        { id: 'lmstudio', name: 'LM Studio', baseUrl: 'http://localhost:1234', models: ['m1'] },
    ],
    checkedAt: new Date().toISOString(),
}

const row = (
    path: string,
    value: SettingValue['value'],
    layer: SettingValue['layer'] = 'default'
): SettingValue => ({ path, value, layer, editable: layer === 'default' || layer === 'user' })

/** The seventeen advanced settings as a fresh engine answers, with a few set by a layer. */
export const SETTINGS_ROWS: SettingValue[] = [
    row('ai.small_model', 'tiny', 'user'),
    row('ai.temperature', 0.3, 'user'),
    row('ai.max_output_tokens', null),
    row('ai.context_window_tokens', null),
    row('ai.accepts_images', null),
    row('ai.price_input_per_mtok', null),
    row('ai.price_output_per_mtok', null),
    row('ai.price_cached_input_per_mtok', null),
    row('ai.api', 'chat'),
    row('ai.timeout_seconds', 60),
    row('ai.request_timeout_seconds', 600),
    row('ai.reasoning_effort', null),
    row('ai.show_thinking', false),
    row('ai.compaction', 'off', 'env'),
    row('ai.compaction_trigger_percent', 50, 'project'),
    row('ai.allow_data_sharing', false),
    row('ai.app_attribution', true),
]

const PLAN = {
    planId: 'plan-1',
    file: '/home/u/.config/saya/config.toml',
    created: false,
    changes: [{ path: 'ai.model', before: 'old', after: 'gpt-x' }],
}

/** A v2 engine's setup methods, all answering; override any. */
export function v2Api(over: Partial<SetupApi> = {}): SetupApi {
    return {
        version: 2,
        status: vi.fn(async () => ({
            configured: true,
            provider: 'openai',
            model: 'gpt-x',
            keySource: 'keyring' as const,
            keyName: 'openai',
            problems: [],
        })),
        providers: vi.fn(async () => CATALOGUE),
        plan: vi.fn(async () => PLAN),
        apply: vi.fn(async () => ({ written: [PLAN.file] })),
        probe: vi.fn(async () => ({ ok: true, message: 'Reached the provider.' })),
        // As a real provider's list does, it has the provider's own usual model.
        models: vi.fn(async ({ provider }: { provider: string }) => {
            const usual = CATALOGUE.find(p => p.id === provider)?.defaultModel
            if (!usual || MODELS.models.some(m => m.id === usual)) return MODELS
            return { ...MODELS, models: [...MODELS.models, { id: usual, source: 'live' as const }] }
        }),
        local: vi.fn(async () => LOCAL),
        check: vi.fn(async () => ({ ok: true, code: 'ok' as const, message: 'It works.' })),
        settings: vi.fn(async () => ({ values: SETTINGS_ROWS })),
        ...over,
    }
}

/** A v1 engine: the r5 methods only, no groups and no connection facts. */
export function v1Api(over: Partial<SetupApi> = {}): SetupApi {
    const full = v2Api()
    return {
        status: full.status,
        providers: vi.fn(async () => [
            { id: 'openai', name: 'OpenAI', needsBaseUrl: false, defaultModel: 'gpt-x' },
            { id: 'groq', name: 'Groq', needsBaseUrl: false, defaultModel: 'g-1' },
            { id: 'ollama', name: 'Ollama', needsBaseUrl: false, defaultModel: 'llama3' },
            { id: 'openai_compatible', name: 'OpenAI-compatible', needsBaseUrl: true },
        ]),
        plan: full.plan,
        apply: full.apply,
        probe: full.probe,
        ...over,
    }
}

export const fakeKeys = () => ({
    store: vi.fn(async () => undefined),
    remove: vi.fn(async () => undefined),
    openKeyPage: vi.fn(async () => undefined),
})

export const preset = (id: string): ProviderPreset => {
    const found = CATALOGUE.find(p => p.id === id)
    if (!found) throw new Error(`no fake provider ${id}`)
    return found
}
