import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from './engine'

/**
 * The model, profile and effort options a chat offers, against a real engine:
 * `SAYA_BIN=/path/to/saya npm run test:live`. Throwaway home, no key, no model call. What an
 * older engine does not offer (profiles, facts) is not required; what it offers must parse.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine model picker (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    beforeAll(async () => {
        engine = startEngine(bin as string, 'picker')
        await engine.client.initialize()
    })
    afterAll(() => engine?.stop())

    it('offers a model option whose choices parse, with facts only of the right shape', async () => {
        const opened = await engine.client.newSession({ cwd: engine.workspace })
        const options = opened.configOptions ?? []
        const model = options.find(o => o.id === 'model')
        expect(model?.type).toBe('select')
        if (model?.type !== 'select') return
        expect(model.options.some(o => o.value === model.currentValue)).toBe(true)
        for (const choice of model.options) {
            const f = choice.facts
            if (!f) continue
            for (const n of [f.contextWindow, f.priceIn, f.priceOut])
                expect(n === undefined || Number.isFinite(n)).toBe(true)
        }
    })

    it('offers a profile option, when it has one, whose current value is one of its choices', async () => {
        const opened = await engine.client.newSession({ cwd: engine.workspace })
        const profile = opened.configOptions?.find(o => o.id === 'profile')
        if (profile?.type !== 'select') return
        expect(profile.options.map(o => o.value)).toContain(profile.currentValue)
    })
})
