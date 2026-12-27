import type { Params } from './script-details'

/** What the scripted engine knows about each provider: enough to show every state in the app. */
const PROVIDERS = [
    ['openai', 'OpenAI', 'popular', 'key', 'OPENAI_API_KEY', 'gpt-x'],
    ['anthropic', 'Anthropic', 'popular', 'key', 'ANTHROPIC_API_KEY', 'claude-x'],
    ['gemini', 'Gemini', 'popular', 'key', 'GEMINI_API_KEY', 'gemini-x'],
    ['ollama', 'Ollama', 'popular', 'local', undefined, 'llama3'],
    ['groq', 'Groq', 'hosted', 'key', 'GROQ_API_KEY', 'groq-x'],
    ['mistral', 'Mistral', 'hosted', 'key', 'MISTRAL_API_KEY', 'mistral-x'],
    ['deepseek', 'DeepSeek', 'hosted', 'key', 'DEEPSEEK_API_KEY', 'deepseek-x'],
    [
        'openai_compatible',
        'OpenAI-compatible endpoint',
        'custom',
        'compatible',
        undefined,
        undefined,
    ],
    ['azure', 'Azure OpenAI', 'cloud', 'cloud', undefined, undefined],
] as const

/** Providers whose key the scripted environment "already has" (shown as a key in the environment). */
const ENV = new Set(['gemini'])

const MODELS = [
    {
        id: 'gpt-x',
        contextWindow: 400_000,
        maxOutput: 128_000,
        images: true,
        tools: true,
        reasoning: true,
        price: { input: 1.25, output: 10 },
    },
    {
        id: 'gpt-x-mini',
        contextWindow: 128_000,
        images: true,
        tools: true,
        price: { input: 0.25, output: 2 },
    },
    { id: 'claude-x', contextWindow: 200_000, images: true, tools: true, reasoning: true },
    { id: 'llama3', contextWindow: 8_000, tools: true },
]

const keyNameOf = (id: string) => id

/**
 * The setup methods of a v2 engine, with a small world behind them: which provider is active,
 * which keys the key store holds (shared with the playground's fake key store), and a config.
 */
export class SetupScript {
    private active = 'anthropic'
    private model = 'claude-x'
    private planned = 0
    private pending = new Map<string, { provider: string; model: string }>()

    private configured: boolean

    constructor(
        private readonly keys: Set<string>,
        private readonly first: { unconfigured?: boolean; probeFails?: boolean } = {}
    ) {
        this.configured = !first.unconfigured
    }

    handle(method: string, params: Params): unknown {
        switch (method) {
            case '_saya/setup/status':
                return this.status()
            case '_saya/setup/providers':
                return { providers: this.providers() }
            case '_saya/setup/models':
                return this.models(params)
            case '_saya/setup/local':
                return this.local(params)
            case '_saya/setup/check':
                return this.check(params)
            case '_saya/setup/plan':
                return this.plan(params)
            case '_saya/setup/apply':
                return this.apply(params)
            case '_saya/setup/probe':
                return this.first.probeFails
                    ? { ok: false, code: 'auth', message: 'The provider answered 401.' }
                    : { ok: true, code: 'ok', message: 'Reached the provider.' }
            case '_saya/setup/settings':
                return { values: [] }
            default:
                return undefined
        }
    }

    private status() {
        const stored = this.keys.has(keyNameOf(this.active))
        return {
            configured: this.configured,
            provider: this.active,
            model: this.model,
            keySource: stored ? 'keyring' : 'env',
            // As the engine does, name the variable a key is read from.
            keyName: stored
                ? keyNameOf(this.active)
                : PROVIDERS.find(p => p[0] === this.active)?.[4],
            problems: [],
        }
    }

    private providers() {
        return PROVIDERS.map(([id, name, group, kind, envVar, defaultModel]) => ({
            id,
            name,
            needsBaseUrl: kind === 'compatible',
            ...(defaultModel ? { defaultModel } : {}),
            ...(envVar ? { keyEnvVar: envVar } : {}),
            group,
            kind,
            keyOptional: kind === 'local' || kind === 'compatible',
            connection: {
                active: this.configured && id === this.active,
                keyStored: this.keys.has(keyNameOf(id)),
                envKey: ENV.has(id),
            },
            ...(kind === 'cloud'
                ? {
                      cloud: {
                          fields: [{ key: 'resource', label: 'Resource URL', required: true }],
                      },
                  }
                : {}),
        }))
    }

    private models(params: Params) {
        const provider = params.provider as string
        const live = this.keys.has(keyNameOf(provider)) || ENV.has(provider)
        return live
            ? {
                  models: MODELS.map(m => ({ ...m, source: 'live' })),
                  live: true,
                  fetchedAt: new Date().toISOString(),
              }
            : {
                  models: MODELS.map(m => ({ id: m.id, source: 'catalogue' })),
                  live: false,
                  message: 'No key to list models with, so this is the built-in list.',
              }
    }

    private local(params: Params) {
        const extra = ((params.hosts as string[] | undefined) ?? []).map(baseUrl => ({
            id: 'ollama',
            name: 'Ollama',
            baseUrl,
            models: ['llama3'],
        }))
        return {
            runtimes: [
                {
                    id: 'ollama',
                    name: 'Ollama',
                    baseUrl: 'http://localhost:11434',
                    models: ['llama3', 'qwen3'],
                },
                {
                    id: 'lmstudio',
                    name: 'LM Studio',
                    baseUrl: 'http://localhost:1234',
                    models: ['phi-4'],
                },
                ...extra,
            ],
            checkedAt: new Date().toISOString(),
        }
    }

    private check(params: Params) {
        const provider = params.provider as string
        const model = params.model as string
        const kind = PROVIDERS.find(p => p[0] === provider)?.[3]
        const keyed = this.keys.has(keyNameOf(provider)) || ENV.has(provider)
        if (kind === 'key' && !keyed)
            return { ok: false, code: 'auth', message: 'The provider answered 401.' }
        if (!MODELS.some(m => m.id === model) && kind === 'key')
            return { ok: false, code: 'model', message: `No model named ${model}.` }
        return { ok: true, code: 'ok', message: 'The provider answered.' }
    }

    private plan(params: Params) {
        const provider = params.provider as string
        const model = params.model as string
        const id = `plan-${++this.planned}`
        this.pending.set(id, { provider, model })
        return {
            planId: id,
            file: '/playground/saya/config.toml',
            created: false,
            changes: [
                { path: 'ai.provider', before: this.active, after: provider },
                { path: 'ai.model', before: this.model, after: model },
                ...(params.keyName
                    ? [{ path: 'ai.api_key', after: `{ keyring = "${params.keyName as string}" }` }]
                    : []),
            ],
        }
    }

    private apply(params: Params) {
        const plan = this.pending.get(params.planId as string)
        if (!plan) throw { code: -32002, message: 'unknown plan' }
        this.pending.delete(params.planId as string)
        this.active = plan.provider
        this.model = plan.model
        this.configured = true
        return { written: ['/playground/saya/config.toml'] }
    }
}
