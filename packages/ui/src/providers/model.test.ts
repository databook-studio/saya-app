import type { ProviderPreset } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { CATALOGUE } from '../../test/providers-fakes'
import { badgeOf, factBadges, groupOf, kindOf, matching, sourceLine } from './model'

const find = (id: string) => CATALOGUE.find(p => p.id === id)!

describe('badgeOf', () => {
    it('says Active before anything else', () => {
        expect(badgeOf(find('openai'), undefined)?.label).toBe('Active')
    })
    it('says Connected for a stored key, and names the variable for an environment key', () => {
        expect(badgeOf(find('groq'), 'openai')?.label).toBe('Connected')
        expect(badgeOf(find('anthropic'), 'openai')?.label).toBe(
            'Key in environment (ANTHROPIC_API_KEY)'
        )
        expect(badgeOf(find('mistral'), 'openai')?.label).toBe('Not set')
    })
    it('badges only the active provider when the engine sends no connection facts', () => {
        const bare: ProviderPreset = { id: 'groq', name: 'Groq', needsBaseUrl: false }
        expect(badgeOf(bare, 'groq')?.label).toBe('Active')
        expect(badgeOf(bare, 'openai')).toBeUndefined()
    })
})

describe('groups of a v1 engine', () => {
    it('derives group and kind from the id', () => {
        const p = (id: string): ProviderPreset => ({ id, name: id, needsBaseUrl: false })
        expect(groupOf(p('anthropic'))).toBe('popular')
        expect(groupOf(p('groq'))).toBe('hosted')
        expect(groupOf(p('openai_compatible'))).toBe('custom')
        expect(groupOf(p('azure'))).toBe('cloud')
        expect(kindOf(p('ollama'))).toBe('local')
        expect(kindOf(p('openai_compatible'))).toBe('compatible')
        expect(kindOf(p('groq'))).toBe('key')
    })
})

describe('matching', () => {
    it('finds by name or id without regard to case', () => {
        expect(matching(CATALOGUE, 'ANTH').map(p => p.id)).toEqual(['anthropic'])
        expect(matching(CATALOGUE, 'compatible').map(p => p.id)).toEqual(['openai_compatible'])
        expect(matching(CATALOGUE, '  ').length).toBe(CATALOGUE.length)
        expect(matching(CATALOGUE, 'zzz')).toEqual([])
    })
})

describe('factBadges and sourceLine', () => {
    it('shows only what is known, in a fixed order', () => {
        expect(
            factBadges({
                id: 'm',
                source: 'live',
                contextWindow: 1_000_000,
                images: true,
                tools: false,
                reasoning: true,
                price: { input: 0.25, output: 2 },
            })
        ).toEqual(['1M context', 'Vision', 'Reasoning', '$0.25 in · $2 out per Mtok'])
        expect(factBadges({ id: 'm', source: 'catalogue' })).toEqual([])
    })

    it('says how long ago a live list was fetched, or that it is the built-in one', () => {
        const base = { models: [], live: true, fetchedAt: '2026-12-14T10:00:00Z' }
        const at = Date.parse('2026-12-14T10:00:00Z')
        expect(sourceLine(base, at + 20_000)).toBe('Fetched just now')
        expect(sourceLine(base, at + 5 * 60_000)).toBe('Fetched 5 min ago')
        expect(sourceLine(base, at + 3 * 3_600_000)).toBe('Fetched 3 h ago')
        expect(sourceLine({ models: [], live: false })).toBe('From the built-in list')
    })
})
