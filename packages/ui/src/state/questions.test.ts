import { AcpClient, createMemoryPair, type AskUserRequest } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { createChatClient, MAX_PENDING_QUESTIONS, QuestionBroker, questionsFor } from './questions'

const request: AskUserRequest = {
    sessionId: 's1',
    question: 'Which color?',
    options: [
        { label: 'Blue', description: 'calm' },
        { label: 'Red', description: '' },
    ],
    allowFreeText: true,
}

const ask = (broker: QuestionBroker, req = request, signal = new AbortController().signal) =>
    Promise.resolve(broker.handler(req, { signal }))

describe('QuestionBroker', () => {
    it('holds a question until the person answers, and never answers by itself', async () => {
        const broker = new QuestionBroker()
        let settled = false
        void ask(broker).then(() => (settled = true))
        await Promise.resolve()
        expect(broker.getSnapshot()).toHaveLength(1)
        expect(settled).toBe(false)
    })

    it('returns an option label, then clears the question', async () => {
        const broker = new QuestionBroker()
        const answer = ask(broker)
        broker.answer(broker.getSnapshot()[0]!.id, 'Blue')
        await expect(answer).resolves.toEqual({ answer: 'Blue' })
        expect(broker.getSnapshot()).toHaveLength(0)
    })

    it("returns the person's own words when free text is allowed", async () => {
        const broker = new QuestionBroker()
        const answer = ask(broker)
        broker.answer(broker.getSnapshot()[0]!.id, '  teal  ')
        await expect(answer).resolves.toEqual({ answer: 'teal' })
    })

    it('keeps the question open when free text is not allowed and the words are not an option', async () => {
        const broker = new QuestionBroker()
        const answer = ask(broker, { ...request, allowFreeText: false })
        const id = broker.getSnapshot()[0]!.id
        broker.answer(id, 'teal')
        expect(broker.getSnapshot()).toHaveLength(1)
        broker.answer(id, 'Red')
        await expect(answer).resolves.toEqual({ answer: 'Red' })
    })

    it('ignores an empty or over-long answer', async () => {
        const broker = new QuestionBroker()
        void ask(broker)
        const id = broker.getSnapshot()[0]!.id
        broker.answer(id, '   ')
        broker.answer(id, 'x'.repeat(5000))
        expect(broker.getSnapshot()).toHaveLength(1)
    })

    it('skips as cancelled, and cancelAll skips everything', async () => {
        const broker = new QuestionBroker()
        const first = ask(broker)
        const second = ask(broker)
        broker.skip(broker.getSnapshot()[0]!.id)
        await expect(first).resolves.toEqual({ cancelled: true })
        broker.cancelAll()
        await expect(second).resolves.toEqual({ cancelled: true })
        expect(broker.getSnapshot()).toHaveLength(0)
    })

    it('drops a question the engine made stale, answering it as cancelled', async () => {
        const broker = new QuestionBroker()
        const controller = new AbortController()
        const answer = ask(broker, request, controller.signal)
        controller.abort()
        await expect(answer).resolves.toEqual({ cancelled: true })
        expect(broker.getSnapshot()).toHaveLength(0)
    })

    it('does not queue without bound: past the cap a question is cancelled at once', async () => {
        const broker = new QuestionBroker()
        for (let i = 0; i < MAX_PENDING_QUESTIONS; i += 1) void ask(broker)
        await expect(ask(broker)).resolves.toEqual({ cancelled: true })
        expect(broker.getSnapshot()).toHaveLength(MAX_PENDING_QUESTIONS)
    })
})

describe('createChatClient', () => {
    it('makes a client whose broker is the one the shell finds, and advertises askUser', async () => {
        const pair = createMemoryPair()
        const sent: string[] = []
        pair.agent.onLine(line => sent.push(line))
        const client = createChatClient({ transport: pair.client })
        expect(client).toBeInstanceOf(AcpClient)
        expect(questionsFor(client)).toBe(questionsFor(client))
        void client.initialize().catch(() => undefined)
        await new Promise(resolve => setTimeout(resolve, 0))
        expect(sent[0]).toContain('"askUser":true')
        await client.close()
    })

    it('a client made elsewhere gets a broker that is never advertised', () => {
        const pair = createMemoryPair()
        const client = new AcpClient({ transport: pair.client })
        expect(questionsFor(client)).toBeInstanceOf(QuestionBroker)
    })
})
