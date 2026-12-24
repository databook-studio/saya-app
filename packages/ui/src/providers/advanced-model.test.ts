import { describe, expect, it } from 'vitest'
import {
    changesOf,
    definitionOf,
    LAYER_TEXT,
    SETTINGS,
    shownValue,
    textOf,
    toValue,
} from './advanced-model'

const def = (path: string) => {
    const found = definitionOf(path)
    if (!found) throw new Error(`no definition for ${path}`)
    return found
}

describe('the advanced settings', () => {
    it('defines the seventeen the engine allows, in its order, each with a label', () => {
        expect(SETTINGS.map(s => s.path)).toEqual([
            'ai.small_model',
            'ai.temperature',
            'ai.max_output_tokens',
            'ai.context_window_tokens',
            'ai.accepts_images',
            'ai.price_input_per_mtok',
            'ai.price_output_per_mtok',
            'ai.price_cached_input_per_mtok',
            'ai.api',
            'ai.timeout_seconds',
            'ai.request_timeout_seconds',
            'ai.reasoning_effort',
            'ai.show_thinking',
            'ai.compaction',
            'ai.compaction_trigger_percent',
            'ai.allow_data_sharing',
            'ai.app_attribution',
        ])
        for (const s of SETTINGS) expect(s.label).not.toBe('')
    })

    it('has no definition for a path the engine did not list', () => {
        expect(definitionOf('ai.base_url')).toBeUndefined()
    })

    it('names the layers the way a person would', () => {
        expect(LAYER_TEXT).toEqual({
            default: 'Default',
            user: 'Your config',
            project: 'Project',
            env: 'Environment',
            cli: 'Command line',
        })
    })
})

describe('toValue', () => {
    it('reads a number, a whole number, a switch and a choice, and a blank as "remove"', () => {
        expect(toValue(def('ai.temperature'), '0.25')).toEqual({ ok: true, value: 0.25 })
        expect(toValue(def('ai.max_output_tokens'), '2048')).toEqual({ ok: true, value: 2048 })
        expect(toValue(def('ai.show_thinking'), 'true')).toEqual({ ok: true, value: true })
        expect(toValue(def('ai.show_thinking'), 'false')).toEqual({ ok: true, value: false })
        expect(toValue(def('ai.api'), 'responses')).toEqual({ ok: true, value: 'responses' })
        expect(toValue(def('ai.small_model'), '  tiny ')).toEqual({ ok: true, value: 'tiny' })
        for (const s of SETTINGS) expect(toValue(s, '  ')).toEqual({ ok: true, value: null })
    })

    it.each([
        ['ai.max_output_tokens', '1.5'],
        ['ai.max_output_tokens', 'abc'],
        ['ai.temperature', '1e'],
        ['ai.temperature', 'NaN'],
        ['ai.temperature', 'Infinity'],
        ['ai.compaction_trigger_percent', '0'],
        ['ai.compaction_trigger_percent', '101'],
        ['ai.api', 'streaming'],
        ['ai.show_thinking', 'maybe'],
    ])('refuses %s = %s, with a reason', (path, text) => {
        const out = toValue(def(path), text)
        expect(out.ok).toBe(false)
        if (!out.ok) expect(out.message).not.toBe('')
    })
})

describe('shownValue and textOf', () => {
    it('shows what is in force, and nothing for no value', () => {
        expect(shownValue(0.3)).toBe('0.3')
        expect(shownValue(true)).toBe('On')
        expect(shownValue(false)).toBe('Off')
        expect(shownValue('chat')).toBe('chat')
        expect(shownValue(null)).toBe('Not set')
        expect(textOf(0.3)).toBe('0.3')
        expect(textOf(null)).toBe('')
        expect(textOf(false)).toBe('false')
    })
})

describe('changesOf', () => {
    const values = [
        { path: 'ai.temperature', value: 0.3, layer: 'user', editable: true },
        { path: 'ai.timeout_seconds', value: 60, layer: 'default', editable: true },
        { path: 'ai.small_model', value: 'tiny', layer: 'user', editable: true },
        { path: 'ai.compaction', value: 'off', layer: 'env', editable: false },
    ] as const

    it('keeps only what differs from the value in force', () => {
        expect(
            changesOf(values, {
                'ai.temperature': '0.2',
                'ai.timeout_seconds': '60',
                'ai.small_model': 'tiny',
            })
        ).toEqual({ ok: true, changes: { 'ai.temperature': 0.2 } })
    })

    it('sends null to remove a setting', () => {
        expect(changesOf(values, { 'ai.small_model': '' })).toEqual({
            ok: true,
            changes: { 'ai.small_model': null },
        })
    })

    it('never changes a setting another layer owns', () => {
        expect(changesOf(values, { 'ai.compaction': 'manual' })).toEqual({ ok: true, changes: {} })
    })

    it('reports the first path that cannot be read', () => {
        const out = changesOf(values, { 'ai.temperature': 'warm' })
        expect(out).toMatchObject({ ok: false, path: 'ai.temperature' })
    })
})
