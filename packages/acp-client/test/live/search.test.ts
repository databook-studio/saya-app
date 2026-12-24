import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startProvider, type FakeProvider } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/** Searching saved chats against a real engine and a scripted model. */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live search (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine

    beforeAll(async () => {
        provider = await startProvider([{ text: 'The parser drops quoted commas.' }])
        engine = startEngine(bin as string, 'search', { modelBaseUrl: provider.baseUrl })
        await engine.client.initialize()
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    it('finds what the agent said in a saved chat', async ({ skip }) => {
        if (!engine.client.capabilities?.saya.sessionSearch) skip()
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        await engine.client.prompt(sessionId, 'look at the parser')
        const found = await engine.client.saya.searchSessions('quoted commas')
        expect(found.truncated).toBe(false)
        expect(found.hits).toMatchObject([{ sessionId, cwd: engine.workspace }])
        expect(found.hits[0]?.snippet).toContain('quoted commas')
    })
})
