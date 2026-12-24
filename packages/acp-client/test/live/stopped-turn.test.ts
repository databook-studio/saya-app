import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RpcError, type AcpEvent } from '../../src'
import { startProvider, type FakeProvider } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/** A failed turn kept and replayed, against a real engine and a scripted model. */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live stopped turn (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine

    beforeAll(async () => {
        provider = await startProvider([{ status: 401 }])
        engine = startEngine(bin as string, 'stopped', { modelBaseUrl: provider.baseUrl })
        await engine.client.initialize()
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    it('names the failed turn and says how it ended after a reload', async ({ skip }) => {
        // The capability that came with kept turns.
        if (!engine.client.capabilities?.saya.instructions) skip()
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        const error = await engine.client
            .prompt(sessionId, 'tidy the parser')
            .catch((e: unknown) => e)
        expect(error).toBeInstanceOf(RpcError)
        expect((error as RpcError).data).toMatchObject({ messageId: 'msg-1' })
        await engine.restart()
        await engine.client.initialize()
        const events: AcpEvent[] = []
        engine.client.onEvent(event => events.push(event))
        await engine.client.loadSession({ sessionId, cwd: engine.workspace })
        const ends = events.flatMap(e =>
            e.type === 'session_update' && e.update.sessionUpdate === 'session_info_update'
                ? [e.update.ended]
                : []
        )
        expect(ends.filter(Boolean)).toMatchObject([{ how: 'failed', messageId: 'msg-1' }])
    })
})
