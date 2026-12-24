import type { ModelProfile, ProfilesInfo, SetupModels } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { draftOptions, DRAFT_MODES } from './draft-options'

const profile = (name: string, over: Partial<ModelProfile> = {}): ModelProfile => ({
    name,
    provider: 'openrouter',
    model: `vendor/${name}-model`,
    layer: 'user',
    editable: true,
    usable: true,
    ...over,
})
const info = (build?: string): ProfilesInfo => ({
    profiles: [profile('fast'), profile('deep'), profile('broken', { usable: false })],
    roles: build ? { build: { profile: build, layer: 'user', editable: true } } : {},
})
const models: SetupModels = {
    live: true,
    models: [
        { id: 'vendor/fast-model', source: 'live', contextWindow: 128_000 },
        {
            id: 'vendor/deep-model',
            source: 'live',
            reasoning: true,
            price: { input: 3, output: 15 },
        },
        { id: 'vendor/other', source: 'live' },
    ],
}
const byId = (options: ReturnType<typeof draftOptions>, id: string) => {
    const found = options.find(o => o.id === id)
    return found?.type === 'select' ? found : undefined
}

describe('draftOptions: what the composer offers before the first message', () => {
    it('lists the usable profiles with the build role selected', () => {
        const options = draftOptions({ info: info('deep'), models, draft: {} })
        const profiles = byId(options, 'profile')!
        expect(profiles.options.map(o => o.value)).toEqual(['fast', 'deep'])
        expect(profiles.currentValue).toBe('deep')
    })

    it('selects no profile when the engine names no build role', () => {
        const options = draftOptions({ info: info(), models, draft: {}, current: 'vendor/other' })
        expect(byId(options, 'profile')?.currentValue).toBe('')
        expect(byId(options, 'model')?.currentValue).toBe('vendor/other')
    })

    it('shows the profile the person chose over the build role', () => {
        const options = draftOptions({ info: info('deep'), models, draft: { profile: 'fast' } })
        expect(byId(options, 'profile')?.currentValue).toBe('fast')
        expect(byId(options, 'model')?.currentValue).toBe('vendor/fast-model')
    })

    it('lists the live models with their facts, the current one first', () => {
        const options = draftOptions({ info: info('fast'), models, draft: {} })
        const model = byId(options, 'model')!
        expect(model.currentValue).toBe('vendor/fast-model')
        expect(model.options.map(o => o.value)).toEqual([
            'vendor/fast-model',
            'vendor/deep-model',
            'vendor/other',
        ])
        expect(model.options[0]?.facts).toEqual({ contextWindow: 128_000 })
        expect(model.options[1]?.facts).toEqual({ reasoning: true, priceIn: 3, priceOut: 15 })
    })

    it('keeps the chosen model in the list even when the listing lacks it', () => {
        const options = draftOptions({ info: info('fast'), models, draft: { model: 'x/own' } })
        const model = byId(options, 'model')!
        expect(model.currentValue).toBe('x/own')
        expect(model.options[0]?.value).toBe('x/own')
    })

    it('offers effort only when the chosen model reasons', () => {
        const none = draftOptions({ info: info('fast'), models, draft: {} })
        expect(byId(none, 'effort')).toBeUndefined()
        const deep = draftOptions({ info: info('deep'), models, draft: {} })
        expect(byId(deep, 'effort')?.options.map(o => o.name)).toEqual([
            'Adaptive',
            'Low',
            'Medium',
            'High',
        ])
        expect(byId(deep, 'effort')?.currentValue).toBe('adaptive')
        const high = draftOptions({ info: info('deep'), models, draft: { effort: 'high' } })
        expect(byId(high, 'effort')?.currentValue).toBe('high')
    })

    it('has no profile option without a usable profile, and still lists the models', () => {
        const bare: ProfilesInfo = { profiles: [profile('x', { usable: false })], roles: {} }
        const options = draftOptions({
            info: bare,
            models,
            draft: {},
            current: 'vendor/fast-model',
        })
        expect(byId(options, 'profile')).toBeUndefined()
        expect(byId(options, 'model')?.currentValue).toBe('vendor/fast-model')
    })

    it('offers nothing for the model while nothing is known about it', () => {
        expect(draftOptions({ info: undefined, models: undefined, draft: {} })).toEqual([])
    })
})

describe('DRAFT_MODES', () => {
    it('are the modes the engine offers, never a bypass', () => {
        expect(DRAFT_MODES.availableModes.map(m => m.id)).toEqual([
            'ask',
            'accept-edits',
            'read-only',
            'plan',
        ])
        expect(DRAFT_MODES.currentModeId).toBe('ask')
    })
})
