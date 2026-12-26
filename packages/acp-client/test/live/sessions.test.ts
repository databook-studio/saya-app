import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startProvider, type FakeProvider, type Step } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/** Paging and deleting saved chats, against a real engine and a scripted model. */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live saved chats (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    let steps: Step[]

    beforeAll(async () => {
        const hello = Array.from({ length: 53 }, () => ({ text: 'hello' }))
        steps = [...hello, { hang: true }]
        provider = await startProvider(steps)
        engine = startEngine(bin as string, 'saved', { modelBaseUrl: provider.baseUrl })
        await engine.client.initialize()
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    const chat = async (words: string) => {
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        await engine.client.prompt(sessionId, words)
        await engine.client.closeSession(sessionId)
        return sessionId
    }
    const every = async () => {
        const ids: string[] = []
        let cursor: string | undefined
        do {
            const page = await engine.client.sessionPage(cursor ? { cursor } : {})
            ids.push(...page.sessions.map(s => s.sessionId))
            cursor = page.nextCursor
        } while (cursor)
        return ids
    }

    it('pages past fifty, and deletes for good', async ({ skip }) => {
        if (!engine.client.capabilities?.sessions.delete) skip()
        const made: string[] = []
        for (let i = 0; i < 53; i++) made.push(await chat(`question ${i}`))
        const first = await engine.client.sessionPage()
        expect(first.sessions).toHaveLength(50)
        expect(first.nextCursor).toBeDefined()
        expect(new Set(await every())).toEqual(new Set(made))
        const inFolder = await engine.client.sessionPage({ cwd: engine.workspace })
        expect(inFolder.sessions).toHaveLength(50)

        await engine.client.deleteSession(made[0]!)
        expect(await every()).not.toContain(made[0])
        // Deleting what is not there is not an error.
        await engine.client.deleteSession(made[0]!)
    }, 120_000)

    it('will not delete a working chat, forced or not, until it is closed', async ({ skip }) => {
        if (!engine.client.capabilities?.sessions.delete) skip()
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        const asked = provider.requests.length
        const turn = engine.client.prompt(sessionId, 'wait').catch(() => undefined)
        while (provider.requests.length === asked) await new Promise(r => setTimeout(r, 50))
        for (const force of [false, true])
            await expect(engine.client.deleteSession(sessionId, { force })).rejects.toMatchObject({
                data: { reason: 'running' },
            })
        await engine.client.closeSession(sessionId)
        await turn
        await engine.client.deleteSession(sessionId, { force: true })
        expect(await every()).not.toContain(sessionId)
    }, 60_000)

    it('deletes a chat while another chat of its folder stays open', async ({ skip }) => {
        if (!engine.client.capabilities?.sessions.delete) skip()
        const open = async (words: string) => {
            const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
            await engine.client.prompt(sessionId, words)
            return sessionId
        }
        // The script's last step hangs from here on: answer these two first.
        steps.splice(0, steps.length, { text: 'one' }, { text: 'two' })
        const [first, second] = [await open('one'), await open('two')]
        expect(await engine.client.deleteSession(first)).toEqual({})
        const left = await every()
        expect(left).not.toContain(first)
        expect(left).toContain(second)
        await engine.client.closeSession(second)
        await engine.client.deleteSession(second)
    }, 60_000)
})
