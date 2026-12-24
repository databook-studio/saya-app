import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startProvider, type FakeProvider } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/** A written title, asked for at `initialize`, against a real engine and a scripted model. */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live titles (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    const titles: string[] = []

    beforeAll(async () => {
        provider = await startProvider([{ text: 'Done.' }, { text: 'Quoted comma parser fix' }])
        engine = startEngine(bin as string, 'titles', {
            modelBaseUrl: provider.baseUrl,
            generateTitles: true,
        })
        await engine.client.initialize()
        engine.client.onEvent(event => {
            if (event.type !== 'session_update') return
            const { update } = event
            if (update.sessionUpdate === 'session_info_update' && update.title)
                titles.push(update.title)
        })
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    it('sends the first question, then the written title', async () => {
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        await engine.client.prompt(sessionId, 'please look at why the parser drops commas')
        await vi.waitFor(() => expect(titles.at(-1)).toBe('Quoted comma parser fix'), {
            timeout: 10_000,
        })
        expect(provider.requests).toHaveLength(2)
    })
})
