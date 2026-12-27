import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AcpEvent } from '../../src'
import { startProvider, type FakeProvider, type Step } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/**
 * How an engine says that a turn paused, and that a command did not succeed. 0.5.11 says the
 * first only in words and settles the command as completed; later engines name a reason and
 * settle it as failed. The app handles both, so both are checked here.
 */
const bin = process.env.SAYA_BIN
const read: Step = { tool: 'read', args: { path: 'a.txt' } }

describe.skipIf(!bin)('live turn outcomes (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    const steps: Step[] = []
    const events: AcpEvent[] = []
    let paused = ''

    beforeAll(async () => {
        provider = await startProvider(steps)
        engine = startEngine(bin as string, 'outcomes', { modelBaseUrl: provider.baseUrl })
        engine.client.onEvent(event => events.push(event))
        engine.client.onPermissionRequest(async request => ({
            outcome: 'selected',
            optionId: request.options.find(o => o.kind === 'allow_once')?.optionId ?? '',
        }))
        await engine.client.initialize()
        writeFileSync(join(engine.workspace, 'a.txt'), 'one\n')
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    const ask = async (...next: Step[]) => {
        steps.length = 0
        steps.push(...next)
        events.length = 0
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        const result = await engine.client.prompt(sessionId, 'go')
        const updates = events.flatMap(e => (e.type === 'session_update' ? [e.update] : []))
        const said = updates.flatMap(u =>
            u.sessionUpdate === 'agent_message_chunk' && u.content.type === 'text'
                ? [u.content.text]
                : []
        )
        return { sessionId, result, updates, said }
    }

    it('says why it paused: by reason, or on 0.5.11 in words the app knows', async () => {
        const repeats = Array.from({ length: 8 }, () => read)
        const { sessionId, result, said } = await ask(...repeats, { text: 'stopping here' })
        paused = sessionId
        if (result.stopped) {
            expect(result.stopped).toBe('repeating')
            expect(said.at(-1)).not.toMatch(/saya |limits\./)
        } else {
            expect(said.at(-1)).toMatch(/^stopped: \S+ returned the same result \d+ times/)
        }
    }, 60_000)

    it('replays a paused turn with how it ended and the reason', async () => {
        await engine.client.closeSession(paused)
        events.length = 0
        await engine.client.loadSession({ sessionId: paused, cwd: engine.workspace })
        const ended = events.flatMap(e =>
            e.type === 'session_update' && e.update.sessionUpdate === 'session_info_update'
                ? (e.update.ended ?? [])
                : []
        )
        // The app words the pause from this: the saved sentence, or a reason name.
        expect(ended).toHaveLength(1)
        expect(ended[0]!.how).toBe('paused')
        expect(ended[0]!.stopped ?? ended[0]!.reason).toMatch(
            /^(repeating$|stopped: \S+ returned the same result \d+ times)/
        )
    }, 60_000)

    it('settles a command that exits 2, saying the code where it says it failed', async () => {
        const { updates } = await ask(
            { tool: 'shell', args: { command: 'echo nope; exit 2' } },
            { text: 'done' }
        )
        const settled = updates.flatMap(u =>
            u.sessionUpdate === 'tool_call_update' && u.content ? [u] : []
        )
        const last = settled.at(-1)!
        const output = last.content!.flatMap(c =>
            c.type === 'content' && c.content.type === 'text' ? [c.content.text] : []
        )
        expect(output.join('')).toContain('nope')
        if (last.status === 'failed') expect(output.join('')).toMatch(/\nexit code 2$/)
        else expect(last.status).toBe('completed')
    }, 60_000)
})
