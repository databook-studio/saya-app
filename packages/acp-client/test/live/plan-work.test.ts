import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AcpEvent } from '../../src'
import { startProvider, type FakeProvider, type Step } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/**
 * An approved plan, against either engine. 0.5.11 only leaves Plan mode: the work starts when
 * the person says so. Later engines carry it out in the same prompt and mark what the person
 * did not type. The mark on listed commands tells the app which it has.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live approved plan (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    const steps: Step[] = []
    let events: AcpEvent[] = []
    // Set by the first case: the Stop case only means something where the engine carries out.
    let carriesOut: boolean | undefined
    const write = (path: string): Step => ({ tool: 'write', args: { path, content: 'done\n' } })

    beforeAll(async () => {
        provider = await startProvider(steps)
        engine = startEngine(bin as string, 'planwork', { modelBaseUrl: provider.baseUrl })
        execFileSync('git', ['init', '-q'], { cwd: engine.workspace })
        engine.client.onEvent(event => events.push(event))
        engine.client.onPermissionRequest(async request => ({
            outcome: 'selected',
            optionId:
                request.toolCall.kind === 'switch_mode'
                    ? 'approve_plan'
                    : (request.options.find(o => o.kind === 'allow_once')?.optionId ?? ''),
        }))
        await engine.client.initialize()
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    const updates = () => events.flatMap(e => (e.type === 'session_update' ? [e.update] : []))
    const carries = () =>
        updates().some(
            u =>
                u.sessionUpdate === 'available_commands_update' &&
                u.availableCommands.some(c => c.needs)
        )

    it('does the work, or waits to be told, as the command marks say', async () => {
        events = []
        steps.length = 0
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        await engine.client.setMode(sessionId, 'plan')
        steps.push({ text: '1. write out.txt' }, write('out.txt'), { text: 'written' })
        const planned = await engine.client.prompt(sessionId, 'plan it')
        const marked = carries()
        carriesOut = marked
        const done = () => existsSync(join(engine.workspace, 'out.txt'))
        expect(planned.stopReason).toBe('end_turn')
        expect(done()).toBe(marked)
        if (!marked) {
            await engine.client.prompt(sessionId, 'Go ahead')
            expect(done()).toBe(true)
            return
        }
        const needs = updates().flatMap(u =>
            u.sessionUpdate === 'available_commands_update'
                ? u.availableCommands.filter(c => c.needs).map(c => `${c.name}:${c.needs}`)
                : []
        )
        expect(needs).toContain('review:git')
        await engine.client.closeSession(sessionId)
        events = []
        await engine.client.loadSession({ sessionId, cwd: engine.workspace })
        const said = updates().flatMap(u =>
            u.sessionUpdate === 'user_message_chunk' ? [[u.kind, u.messageId]] : []
        )
        expect(said.map(s => s[0])).toEqual([undefined, 'planApproved'])
        // The answer named the second turn; the app gives the first the number before it.
        expect(said[1]![1]).toBe(planned.messageId)
        expect(Number(said[0]![1]!.slice(4)) + 1).toBe(Number(said[1]![1]!.slice(4)))
    }, 60_000)

    it('can be stopped while it carries the plan out', async ({ skip }) => {
        events = []
        steps.length = 0
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        expect(carriesOut).toBeDefined()
        if (!carriesOut) skip()
        await engine.client.setMode(sessionId, 'plan')
        steps.push({ text: '1. wait' }, { hang: true })
        const asked = provider.requests.length
        const turn = engine.client.prompt(sessionId, 'plan it')
        while (provider.requests.length < asked + 2) await new Promise(r => setTimeout(r, 50))
        engine.client.cancel(sessionId)
        expect((await turn).stopReason).toBe('cancelled')
    }, 60_000)
})
