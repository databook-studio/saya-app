// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startEngine, type LiveEngine } from '../../../acp-client/test/live/engine'
import { startProvider, type FakeProvider } from '../../../acp-client/test/support/fake-provider'
import { SayaStore } from '../../src/state/store'

/**
 * The app's store against a real engine, which keeps only a few chats open:
 * `SAYA_BIN=/path/to/saya npm run test:live --workspace @saya/ui`. Throwaway home, a scripted
 * model on the loopback interface, no key.
 */
const bin = process.env.SAYA_BIN
const WAIT = { timeout: 20_000, interval: 50 }

describe.skipIf(!bin)('live engine: more chats than it keeps open (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    let store: SayaStore

    beforeAll(async () => {
        provider = await startProvider()
        engine = startEngine(bin as string, 'open-limit', { modelBaseUrl: provider.baseUrl })
        store = new SayaStore(engine.client)
        await store.start(engine.workspace)
        expect(store.getSnapshot().engine.state).toBe('ready')
    })
    afterAll(async () => {
        store?.stop()
        await engine?.stop()
        await provider?.stop()
    })

    const view = (id: string) => store.getSnapshot().sessions[id]!
    const listed = (id: string) => {
        const { list } = store.getSnapshot()
        return list.status === 'ready' && list.items.some(item => item.sessionId === id)
    }

    async function chat(question: string): Promise<string> {
        store.newChat()
        expect(await store.send(question)).toBe(true)
        const id = store.getSnapshot().activeId!
        expect(view(id).items.filter(i => i.kind === 'notice')).toEqual([])
        await vi.waitFor(() => expect(listed(id)).toBe(true), WAIT)
        return id
    }

    it('opens six chats in a row, then goes back to the first and carries on', async () => {
        const ids = [await chat('question 1')]
        await store.setMode('read-only')
        for (let n = 2; n <= 6; n++) ids.push(await chat(`question ${n}`))
        expect(new Set(ids).size).toBe(6)
        expect(store.getSnapshot().notice).toBeUndefined()

        await store.openSession(ids[0]!)
        expect(store.getSnapshot().activeId).toBe(ids[0])
        expect(store.getSnapshot().notice).toBeUndefined()
        await vi.waitFor(
            () =>
                expect(view(ids[0]!).items.map(i => (i.kind === 'user' ? i.text : ''))).toContain(
                    'question 1'
                ),
            WAIT
        )
        expect(view(ids[0]!).modes?.currentModeId).toBe('read-only')
        expect(await store.send('and again')).toBe(true)
        expect(view(ids[0]!).items.filter(i => i.kind === 'notice')).toEqual([])
    }, 120_000)
})
