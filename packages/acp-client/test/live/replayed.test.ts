import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AcpEvent } from '../../src'
import { startProvider, type FakeProvider } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/** The steps of a turn, replayed after a restart, and the line a `remember` call saved. */
const bin = process.env.SAYA_BIN
const SAID = 'I always use pnpm in this project'

describe.skipIf(!bin)('live replayed steps (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    const events: AcpEvent[] = []
    const calls = () =>
        events.flatMap(e =>
            e.type === 'session_update' &&
            (e.update.sessionUpdate === 'tool_call' ||
                e.update.sessionUpdate === 'tool_call_update')
                ? [e.update]
                : []
        )

    beforeAll(async () => {
        provider = await startProvider([
            { tool: 'write', args: { path: 'made.txt', content: 'one\ntwo\n' } },
            { tool: 'remember', args: { text: 'I always use pnpm', user_words: SAID } },
        ])
        engine = startEngine(bin as string, 'replayed', { modelBaseUrl: provider.baseUrl })
        await engine.client.initialize()
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    it('names the saved line live and keeps the steps across a restart', async ({ skip }) => {
        // The capability that came with the kept steps.
        if (!engine.client.capabilities?.saya.sessionSearch) skip()
        const listen = () => {
            engine.client.onEvent(event => events.push(event))
            engine.client.onPermissionRequest(async () => ({
                outcome: 'selected',
                optionId: 'allow_once',
            }))
        }
        listen()
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        await engine.client.prompt(sessionId, SAID)
        const saved = calls().find(c => c.saved)?.saved
        expect(saved).toMatchObject({ text: 'I always use pnpm', scope: 'project', added: true })

        await engine.restart()
        await engine.client.initialize()
        events.length = 0
        listen()
        await engine.client.loadSession({ sessionId, cwd: engine.workspace })
        const steps = calls()
        expect(steps.map(s => [s.sessionUpdate, s.status, s.replayed !== undefined])).toEqual([
            ['tool_call', 'completed', true],
            ['tool_call', 'completed', true],
        ])
        expect(steps[0]?.replayed).toMatchObject({ linesAdded: 2, linesRemoved: 0 })
    })
})
