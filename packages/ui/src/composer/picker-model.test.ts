import { describe, expect, it } from 'vitest'
import type { SelectOption } from '../state/modes'
import { buildGroups, modelKey, selectable, type Facts } from './picker-model'

const select = (id: string, current: string, values: Array<[string, string]>): SelectOption => ({
    type: 'select',
    id,
    name: id,
    currentValue: current,
    options: values.map(([value, name]) => ({ value, name })),
})

const model = select('model', 'a', [
    ['a', 'Model A'],
    ['b', 'Model B'],
    ['c', 'Model C'],
])
const provider = select('provider', 'ollama', [
    ['ollama', 'Ollama'],
    ['anthropic', 'Anthropic'],
])
const facts: Facts = {
    ollama: {
        models: [
            { id: 'a', contextWindow: 128000, tools: true, source: 'live' },
            { id: 'zz', source: 'live' },
        ],
        live: true,
    },
    anthropic: {
        models: [
            { id: 'claude-x', images: true, source: 'catalogue' },
            { id: 'claude-y', reasoning: true, source: 'catalogue' },
        ],
        live: false,
    },
}
const base = {
    model,
    provider,
    facts,
    currentProvider: 'ollama',
    favourites: new Set<string>(),
    hidden: new Set<string>(),
    showHidden: false,
    query: '',
}

describe('buildGroups', () => {
    it("puts the session's provider first, from the engine's own model list with facts merged in", () => {
        const [first, second] = buildGroups(base)
        expect(first).toMatchObject({
            provider: 'ollama',
            name: 'Ollama',
            current: true,
            status: 'ready',
        })
        expect(first!.rows.map(r => r.id)).toEqual(['a', 'b', 'c'])
        expect(first!.rows[0]).toMatchObject({
            label: 'Model A',
            current: true,
            key: 'ollama/a',
            badges: ['128k context', 'Tools'],
        })
        expect(first!.rows[1]).toMatchObject({ current: false, badges: [] })
        expect(second).toMatchObject({ provider: 'anthropic', name: 'Anthropic', current: false })
        expect(second!.rows.map(r => [r.id, r.badges])).toEqual([
            ['claude-x', ['Vision']],
            ['claude-y', ['Reasoning']],
        ])
    })

    it('shows one group when the engine offers no provider option', () => {
        const groups = buildGroups({ ...base, provider: undefined, currentProvider: '' })
        expect(groups).toHaveLength(1)
        expect(groups[0]).toMatchObject({ provider: '', current: true })
        expect(groups[0]!.rows.map(r => r.id)).toEqual(['a', 'b', 'c'])
    })

    it('uses the option current value when the provider is not given', () => {
        expect(buildGroups({ ...base, currentProvider: '' })[0]?.provider).toBe('ollama')
    })

    it('says a group is still loading or has no list', () => {
        const groups = buildGroups({ ...base, facts: { anthropic: 'loading' } })
        expect(groups[1]).toMatchObject({ status: 'loading', rows: [] })
        const none = buildGroups({ ...base, facts: { anthropic: null } })
        expect(none[1]).toMatchObject({ status: 'none', rows: [] })
        // The session's own list needs no facts to be shown.
        expect(groups[0]).toMatchObject({ status: 'ready' })
        expect(groups[0]!.rows).toHaveLength(3)
    })

    it('lists favourites first within their group', () => {
        const [first] = buildGroups({ ...base, favourites: new Set(['ollama/c']) })
        expect(first!.rows.map(r => [r.id, r.favourite])).toEqual([
            ['c', true],
            ['a', false],
            ['b', false],
        ])
    })

    it('leaves hidden models out unless asked, but never the one in use', () => {
        const hidden = new Set(['ollama/a', 'ollama/b', 'anthropic/claude-x'])
        const [first, second] = buildGroups({ ...base, hidden })
        expect(first!.rows.map(r => r.id)).toEqual(['a', 'c'])
        expect(second!.rows.map(r => r.id)).toEqual(['claude-y'])
        const all = buildGroups({ ...base, hidden, showHidden: true })
        expect(all[0]!.rows.map(r => [r.id, r.hidden])).toEqual([
            ['a', true],
            ['b', true],
            ['c', false],
        ])
    })

    it('narrows by id, label or provider name, ignoring case, and drops empty groups', () => {
        expect(buildGroups({ ...base, query: 'MODEL b' })).toHaveLength(1)
        const byId = buildGroups({ ...base, query: 'claude-y' })
        expect(byId.map(g => g.provider)).toEqual(['anthropic'])
        expect(byId[0]!.rows.map(r => r.id)).toEqual(['claude-y'])
        const byProvider = buildGroups({ ...base, query: 'anthro' })
        expect(byProvider.map(g => g.provider)).toEqual(['anthropic'])
        expect(byProvider[0]!.rows).toHaveLength(2)
        expect(buildGroups({ ...base, query: 'nothing here' })).toEqual([])
    })

    it('lists the rows to move through, in the order they are drawn', () => {
        const rows = selectable(buildGroups({ ...base, favourites: new Set(['ollama/c']) }))
        expect(rows.map(r => r.key)).toEqual([
            'ollama/c',
            'ollama/a',
            'ollama/b',
            'anthropic/claude-x',
            'anthropic/claude-y',
        ])
        expect(modelKey('p', 'a/b')).toBe('p/a/b')
    })
})

describe('buildGroups: profiles and engine facts', () => {
    const profile = select('profile', 'fast', [
        ['fast', 'fast'],
        ['deep', 'deep'],
    ])
    it('puts a Profiles group first, marking the current profile', () => {
        const [first, second] = buildGroups({ ...base, profile })
        expect(first).toMatchObject({ provider: 'profile', name: 'Profiles', status: 'ready' })
        expect(first!.rows.map(r => [r.id, r.kind, r.current])).toEqual([
            ['fast', 'profile', true],
            ['deep', 'profile', false],
        ])
        expect(second!.provider).toBe('ollama')
    })

    it('has no Profiles group without the option, and filters it by the search', () => {
        expect(buildGroups(base).some(g => g.name === 'Profiles')).toBe(false)
        const groups = buildGroups({ ...base, profile, query: 'deep' })
        expect(groups.map(g => g.name)).toEqual(['Profiles'])
    })

    it("badges a row from the choice's own facts when the listing has none", () => {
        const withFacts: SelectOption = {
            ...model,
            options: [
                { value: 'a', name: 'Model A' },
                {
                    value: 'b',
                    name: 'Model B',
                    facts: { contextWindow: 1_000_000, reasoning: true, priceIn: 1, priceOut: 2 },
                },
            ],
        }
        const [first] = buildGroups({ ...base, model: withFacts })
        expect(first!.rows[1]!.badges).toEqual([
            '1M context',
            'Reasoning',
            '$1 in / $2 out per million tokens',
        ])
        // The setup listing's facts still win where it has them.
        expect(first!.rows[0]!.badges).toEqual(['128k context', 'Tools'])
    })
})
