import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AcpEvent } from '../../src'
import { startProvider, type FakeProvider } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/** `MEMORY.md` against a real engine and a scripted model: `SAYA_BIN=… npm run test:live`. */
const bin = process.env.SAYA_BIN
const SAID = 'I always use pnpm in this project'

describe.skipIf(!bin)('live memory (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    let sessionId = ''
    let advertised = false
    const events: AcpEvent[] = []

    beforeAll(async () => {
        provider = await startProvider([
            { tool: 'remember', args: { text: 'I always use pnpm', user_words: SAID } },
        ])
        engine = startEngine(bin as string, 'memory', { modelBaseUrl: provider.baseUrl })
        await engine.client.initialize()
        advertised = engine.client.capabilities?.saya.memory?.add === true
        sessionId = (await engine.client.newSession({ cwd: engine.workspace })).sessionId
        void (async () => {
            for await (const event of engine.client.events()) events.push(event)
        })()
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    it('adds, lists and forgets lines of both scopes', async ({ skip }) => {
        if (!advertised) skip()
        const { saya } = engine.client
        const everywhere = await saya.memoryAdd(sessionId, 'Prefer British spelling', true)
        const project = await saya.memoryAdd(sessionId, 'Use tabs', false)
        const { memory } = await engine.client.sessionDetails(sessionId)
        expect(memory.choices).toBe(true)
        expect(memory.items.map(i => [i.text, i.scope])).toEqual([
            ['Prefer British spelling', 'everywhere'],
            ['Use tabs', 'project'],
        ])
        expect(memory.file?.startsWith(engine.root)).toBe(true)
        expect(readFileSync(memory.file as string, 'utf8')).toContain('Use tabs')
        expect(await saya.memoryForget(sessionId, everywhere.item.id)).toBe(true)
        expect(await saya.memoryForget(sessionId, project.item.id)).toBe(true)
        expect(await saya.memoryForget(sessionId, project.item.id)).toBe(false)
    })

    it('shows a choice the model saves as a remember call', async ({ skip }) => {
        if (!advertised) skip()
        await engine.client.prompt(sessionId, SAID)
        const updates = events.flatMap(e => (e.type === 'session_update' ? [e.update] : []))
        const call = updates.find(u => u.sessionUpdate === 'tool_call')
        expect(call).toMatchObject({ title: 'remember', rawInput: { text: 'I always use pnpm' } })
        const done = updates.find(
            u => u.sessionUpdate === 'tool_call_update' && u.status === 'completed'
        )
        expect(JSON.stringify(done)).toContain('Remembered: I always use pnpm (this project)')
    })
})
