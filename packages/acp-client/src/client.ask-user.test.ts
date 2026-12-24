import { describe, expect, it, vi } from 'vitest'
import { INIT_RESULT, tick, type TestAgent } from '../test/support/test-agent'
import { ready, sent, setup } from '../test/support/client-setup'
import type { AskUserRequest } from './saya'
import { parseSayaCapabilities } from './saya'

const params = {
    sessionId: 's1',
    question: 'Which color?',
    options: [{ label: 'Blue', description: 'calm' }, { label: 'Red' }],
    allowFreeText: true,
}
const ask = { id: 'srv-1', method: '_saya/askUser', params }
const answerTo = (agent: TestAgent) =>
    agent.received.find(f => f.id === 'srv-1' && !('method' in f))

describe('capabilities', () => {
    it('reads the engine limits for a question', () => {
        const saya = { askUser: { maxQuestionChars: 1000, maxOptions: 6 } }
        expect(parseSayaCapabilities({ saya }).askUser).toEqual({
            maxQuestionChars: 1000,
            maxOptions: 6,
        })
        expect(parseSayaCapabilities({ saya: {} }).askUser).toBeUndefined()
    })

    it('advertises askUser only when the host can show a question', async () => {
        const withHandler = await ready({ handlers: { askUser: () => ({ cancelled: true }) } })
        expect(sent(withHandler.agent, 'initialize')[0]?.params).toMatchObject({
            clientCapabilities: { _meta: { saya: { askUser: true } } },
        })
        const plain = await ready()
        expect(sent(plain.agent, 'initialize')[0]?.params).toMatchObject({
            clientCapabilities: {},
        })
        expect(JSON.stringify(sent(plain.agent, 'initialize')[0])).not.toContain('askUser')
    })
})

describe('agent requests: _saya/askUser', () => {
    it('shows the question and sends back the answer', async () => {
        const handler = vi.fn((_r: AskUserRequest) => ({ answer: 'Blue' }))
        const { agent } = await ready({ handlers: { askUser: handler } })
        agent.send(ask)
        await tick()
        expect(handler.mock.calls[0]?.[0]).toEqual({
            sessionId: 's1',
            question: 'Which color?',
            options: [
                { label: 'Blue', description: 'calm' },
                { label: 'Red', description: '' },
            ],
            allowFreeText: true,
        })
        expect(answerTo(agent)).toEqual({ jsonrpc: '2.0', id: 'srv-1', result: { answer: 'Blue' } })
    })

    it('passes a skip on as cancelled', async () => {
        const { agent } = await ready({ handlers: { askUser: () => ({ cancelled: true }) } })
        agent.send(ask)
        await tick()
        expect(answerTo(agent)?.result).toEqual({ cancelled: true })
    })

    it('treats a failing, empty or malformed answer as cancelled, never as a choice', async () => {
        for (const bad of [
            () => {
                throw new Error('boom')
            },
            () => ({ answer: '' }),
            () => ({ answer: 7 }) as never,
            () => ({}) as never,
        ]) {
            const { agent } = await ready({ handlers: { askUser: bad } })
            agent.send(ask)
            await tick()
            expect(answerTo(agent)?.result).toEqual({ cancelled: true })
        }
    })

    it('refuses a question over the limits the engine advertised', async () => {
        const handler = vi.fn(() => ({ answer: 'x' }))
        const { agent, client } = setup({ handlers: { askUser: handler } })
        const saya = { ...INIT_RESULT.agentCapabilities._meta.saya }
        agent.on('initialize', () => ({
            ...INIT_RESULT,
            agentCapabilities: {
                ...INIT_RESULT.agentCapabilities,
                _meta: { saya: { ...saya, askUser: { maxQuestionChars: 10, maxOptions: 1 } } },
            },
        }))
        await client.initialize()
        agent.send({ ...ask, params: { ...params, question: 'q'.repeat(11) } })
        await tick()
        expect(answerTo(agent)).toMatchObject({ error: { code: -32602 } })
        expect(handler).not.toHaveBeenCalled()
    })

    it('refuses more options than the limit', async () => {
        const handler = vi.fn(() => ({ answer: 'x' }))
        const { agent } = await ready({ handlers: { askUser: handler } })
        const options = Array.from({ length: 7 }, (_, i) => ({ label: `o${i}` }))
        agent.send({ ...ask, params: { ...params, options } })
        await tick()
        expect(answerTo(agent)).toMatchObject({ error: { code: -32602 } })
        expect(handler).not.toHaveBeenCalled()
    })

    it('answers -32602 for a malformed request', async () => {
        const { agent } = await ready({ handlers: { askUser: () => ({ answer: 'x' }) } })
        agent.send({ id: 'srv-1', method: '_saya/askUser', params: { sessionId: 's1' } })
        await tick()
        expect(answerTo(agent)).toMatchObject({ error: { code: -32602 } })
    })

    it('is method-not-found when the host registered no handler', async () => {
        const { agent } = await ready()
        agent.send(ask)
        await tick()
        expect(answerTo(agent)).toMatchObject({ error: { code: -32601 } })
    })

    it('ends the wait when the turn is cancelled', async () => {
        let aborted = false
        const { agent, client } = await ready({
            handlers: {
                askUser: (_r, { signal }) =>
                    new Promise(resolve =>
                        signal.addEventListener('abort', () => {
                            aborted = true
                            resolve({ cancelled: true })
                        })
                    ),
            },
        })
        agent.send(ask)
        await tick()
        await client.cancel('s1')
        await tick()
        expect(aborted).toBe(true)
    })
})
