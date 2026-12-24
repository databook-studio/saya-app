import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from './engine'

/**
 * Bypass permissions against a real engine whose user has not opted in (a throwaway home):
 * `SAYA_BIN=/path/to/saya npm run test:live`. No key, no model call.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine: bypass permissions, opt-in off (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    beforeAll(async () => {
        engine = startEngine(bin as string, 'bypass')
        await engine.client.initialize()
    })
    afterAll(() => engine?.stop())

    it('advertises that bypass is not allowed and lists no dangerous mode', async () => {
        expect(engine.client.capabilities?.saya.bypass).toEqual({ allowed: false })
        const opened = await engine.client.newSession({ cwd: engine.workspace })
        expect(opened.modes?.availableModes.some(m => m.dangerous || m.id === 'bypass')).toBe(false)
    })

    it('refuses to switch into bypass', async () => {
        const opened = await engine.client.newSession({ cwd: engine.workspace })
        await expect(engine.client.setMode(opened.sessionId, 'bypass')).rejects.toMatchObject({
            code: -32602,
        })
    })

    it('reports the opt-in as an editable setting that is off, and plans turning it on', async () => {
        const { setup } = engine.client.saya
        expect((await setup.settings()).allowBypassInEditors).toMatchObject({
            value: false,
            editable: true,
        })
        const plan = await setup.plan({ settings: { allowBypassInEditors: true } })
        expect(plan.changes.map(c => c.path)).toContain('permissions.allow_bypass_in_editors')
    })
})
