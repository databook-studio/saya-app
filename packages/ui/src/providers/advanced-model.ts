import type { SettingLayer, SettingValue } from '@saya/acp-client'

type Kind =
    | { type: 'text' }
    | { type: 'number'; whole: boolean; min?: number; max?: number }
    | { type: 'bool' }
    | { type: 'select'; options: readonly string[] }

export interface SettingDef {
    path: string
    label: string
    hint: string
    kind: Kind
}

const number = (whole: boolean, min?: number, max?: number): Kind => ({
    type: 'number',
    whole,
    ...(min === undefined ? {} : { min }),
    ...(max === undefined ? {} : { max }),
})

/** The `[ai]` settings a host may read and change, in the order the engine lists them. */
export const SETTINGS: readonly SettingDef[] = [
    {
        path: 'ai.small_model',
        label: 'Small model',
        hint: 'A cheaper model for short jobs such as chat titles.',
        kind: { type: 'text' },
    },
    {
        path: 'ai.temperature',
        label: 'Temperature',
        hint: 'Higher values vary the answers more.',
        kind: number(false),
    },
    {
        path: 'ai.max_output_tokens',
        label: 'Longest answer (tokens)',
        hint: 'Most tokens one answer may use.',
        kind: number(true),
    },
    {
        path: 'ai.context_window_tokens',
        label: 'Context window (tokens)',
        hint: 'Overrides what SAYA knows about the model.',
        kind: number(true),
    },
    {
        path: 'ai.accepts_images',
        label: 'Accepts images',
        hint: 'Overrides what SAYA knows about the model.',
        kind: { type: 'bool' },
    },
    {
        path: 'ai.price_input_per_mtok',
        label: 'Input price (USD per million tokens)',
        hint: 'Used for cost figures.',
        kind: number(false),
    },
    {
        path: 'ai.price_output_per_mtok',
        label: 'Output price (USD per million tokens)',
        hint: 'Used for cost figures.',
        kind: number(false),
    },
    {
        path: 'ai.price_cached_input_per_mtok',
        label: 'Cached input price (USD per million tokens)',
        hint: 'Used for cost figures.',
        kind: number(false),
    },
    {
        path: 'ai.api',
        label: 'API style',
        hint: 'Chat completions or the responses API.',
        kind: { type: 'select', options: ['chat', 'responses'] },
    },
    {
        path: 'ai.timeout_seconds',
        label: 'Connect timeout (seconds)',
        hint: 'How long to wait for the provider to start answering.',
        kind: number(true),
    },
    {
        path: 'ai.request_timeout_seconds',
        label: 'Request timeout (seconds)',
        hint: 'How long one whole request may take.',
        kind: number(true),
    },
    {
        path: 'ai.reasoning_effort',
        label: 'Reasoning effort',
        hint: 'How much the model thinks before it answers. Not set means adaptive.',
        kind: { type: 'select', options: ['adaptive', 'low', 'medium', 'high'] },
    },
    {
        path: 'ai.show_thinking',
        label: 'Show thinking',
        hint: "Show the model's reasoning when the provider sends it.",
        kind: { type: 'bool' },
    },
    {
        path: 'ai.compaction',
        label: 'Compaction',
        hint: 'When older turns are summarised to free up context.',
        kind: { type: 'select', options: ['auto', 'manual', 'off'] },
    },
    {
        path: 'ai.compaction_trigger_percent',
        label: 'Compact at (percent of context)',
        hint: 'Used when compaction is automatic.',
        kind: number(true, 1, 100),
    },
    {
        path: 'ai.allow_data_sharing',
        label: 'Allow data sharing',
        hint: 'Lets results from data tools be sent to the model provider.',
        kind: { type: 'bool' },
    },
    {
        path: 'ai.app_attribution',
        label: 'Name SAYA to the provider',
        hint: 'Sends the app name to OpenRouter, which shows where requests come from.',
        kind: { type: 'bool' },
    },
]

export const definitionOf = (path: string): SettingDef | undefined =>
    SETTINGS.find(s => s.path === path)

export const LAYER_TEXT: Record<SettingLayer, string> = {
    default: 'Default',
    user: 'Your config',
    project: 'Project',
    env: 'Environment',
    cli: 'Command line',
}

export type Parsed =
    { ok: true; value: string | number | boolean | null } | { ok: false; message: string }

/** What was typed or chosen, as the value the engine takes. A blank removes the setting. */
export function toValue(def: SettingDef, text: string): Parsed {
    const t = text.trim()
    if (t === '') return { ok: true, value: null }
    const kind = def.kind
    if (kind.type === 'text') return { ok: true, value: t }
    if (kind.type === 'bool') {
        if (t === 'true' || t === 'false') return { ok: true, value: t === 'true' }
        return { ok: false, message: 'Choose On or Off.' }
    }
    if (kind.type === 'select') {
        return kind.options.includes(t)
            ? { ok: true, value: t }
            : { ok: false, message: `Choose one of ${kind.options.join(', ')}.` }
    }
    const n = /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : NaN
    if (!Number.isFinite(n)) return { ok: false, message: 'Enter a number.' }
    if (kind.whole && !Number.isInteger(n)) return { ok: false, message: 'Enter a whole number.' }
    if (kind.min !== undefined && n < kind.min)
        return { ok: false, message: `Use ${kind.min} or more.` }
    if (kind.max !== undefined && n > kind.max)
        return { ok: false, message: `Use ${kind.max} or less.` }
    return { ok: true, value: n }
}

/** A value in force, for reading. */
export function shownValue(value: unknown): string {
    if (value === null || value === undefined) return 'Not set'
    if (typeof value === 'boolean') return value ? 'On' : 'Off'
    return String(value)
}

/** A value as the text an input starts with. */
export function textOf(value: unknown): string {
    return value === null || value === undefined ? '' : String(value)
}

export type Changes =
    | { ok: true; changes: Record<string, string | number | boolean | null> }
    | { ok: false; path: string; message: string }

/**
 * The settings the person changed: each draft that reads differently from the value in force. A
 * setting that another layer owns is never changed from here.
 */
export function changesOf(values: readonly SettingValue[], draft: Record<string, string>): Changes {
    const changes: Record<string, string | number | boolean | null> = {}
    for (const current of values) {
        const text = draft[current.path]
        const def = definitionOf(current.path)
        if (text === undefined || !def || !current.editable) continue
        const parsed = toValue(def, text)
        if (!parsed.ok) return { ok: false, path: current.path, message: parsed.message }
        const same = (current.value ?? null) === parsed.value
        if (!same) changes[current.path] = parsed.value
    }
    return { ok: true, changes }
}
