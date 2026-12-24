import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { startProvider, type FakeProvider } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/**
 * What the app relies on when it has several chats and folders: `SAYA_BIN=/path/to/saya npm run
 * test:live`. A throwaway home and a scripted model on the loopback interface, so no key and no
 * real model; the engine's offered tools are read off the model requests.
 */
const bin = process.env.SAYA_BIN
const EDITING = ['edit', 'write', 'shell']

describe.skipIf(!bin)('live engine workspace access (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine

    beforeAll(async () => {
        provider = await startProvider()
    })
    afterAll(() => provider?.stop())
    // A new engine each time, so one test's chats never hold the folder against another's.
    beforeEach(async () => {
        engine = startEngine(bin as string, 'access', {
            engineElsewhere: true,
            modelBaseUrl: provider.baseUrl,
        })
        await engine.client.initialize()
    })
    afterEach(() => engine?.stop())

    const open = () => engine.client.newSession({ cwd: engine.workspace })
    /** The tools offered to the model for this one message. */
    const offered = async (sessionId: string, text: string) => {
        const from = provider.requests.length
        await engine.client.prompt(sessionId, text)
        const request = provider.requests.slice(from).find(r => r.tools.length > 0)
        expect(request, `no model request with tools for "${text}"`).toBeDefined()
        return request?.tools ?? []
    }

    it('lets two chats in the same folder both edit', async () => {
        const first = await open()
        const firstTools = await offered(first.sessionId, 'hello from the first chat')
        const second = await open()
        const secondTools = await offered(second.sessionId, 'hello from the second chat')
        expect(firstTools).toEqual(expect.arrayContaining(EDITING))
        expect(secondTools).toEqual(expect.arrayContaining(EDITING))
        expect(second.workspace?.access ?? 'writable').toBe('writable')
    }, 30_000)

    it('lists a chat of another folder than the engine’s own when asked for none', async () => {
        const { sessionId } = await open()
        await offered(sessionId, 'remember this chat')
        const listed = await engine.client.listSessions()
        expect(listed.map(s => s.sessionId)).toContain(sessionId)
    }, 30_000)

    it('offers helpers when the second message asks for two workers', async () => {
        const { sessionId } = await open()
        await offered(sessionId, 'hello')
        expect(await offered(sessionId, 'start two workers')).toContain('helpers')
    }, 30_000)
})
