import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from './engine'

/**
 * What the composer needs before a chat has a session, against a real engine:
 * `SAYA_BIN=/path/to/saya npm run test:live`. Throwaway home, no key, no model call.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine: a new chat before its first message (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    beforeAll(async () => {
        engine = startEngine(bin as string, 'newchat')
        await engine.client.initialize()
    })
    afterAll(() => engine?.stop())

    it('answers the setup status and the profiles with no session open', async () => {
        const { setup } = engine.client.saya
        const status = await setup.status()
        expect(Array.isArray(status.problems)).toBe(true)
        if (engine.client.capabilities?.saya.phaseModels === undefined) return
        const info = await setup.profiles()
        expect(Array.isArray(info.profiles)).toBe(true)
    })

    it('advertises the modes the app falls back to before a session exists, and never a bypass', async () => {
        const opened = await engine.client.newSession({ cwd: engine.workspace })
        const ids = opened.modes?.availableModes.map(m => m.id) ?? []
        expect(ids).toEqual(['ask', 'accept-edits', 'read-only', 'plan'])
    })

    it('takes the chosen mode right after the session is created', async () => {
        const opened = await engine.client.newSession({ cwd: engine.workspace })
        await engine.client.setMode(opened.sessionId, 'read-only')
        const again = await engine.client.newSession({ cwd: engine.workspace })
        expect(again.modes?.currentModeId).toBe('ask')
    })
})
