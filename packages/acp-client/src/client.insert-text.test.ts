import { describe, expect, it, vi } from 'vitest'
import type { InsertTextRequest } from './saya'
import { tick, type TestAgent } from '../test/support/test-agent'
import { ready } from '../test/support/client-setup'

describe('agent requests: _saya/insertText', () => {
    const ask = {
        id: 'srv-1',
        method: '_saya/insertText',
        params: { sessionId: 's1', text: 'SELECT 1', language: 'sql', target: 'newCell' },
    }
    const answerTo = (agent: TestAgent) =>
        agent.received.find(f => f.id === 'srv-1' && !('method' in f))

    it('round-trips the host decision', async () => {
        const handler = vi.fn((_request: InsertTextRequest) => ({ applied: true }))
        const { agent } = await ready({ handlers: { insertText: handler } })
        agent.send(ask)
        await tick()
        expect(handler.mock.calls[0]?.[0]).toEqual(ask.params)
        expect(answerTo(agent)).toEqual({ jsonrpc: '2.0', id: 'srv-1', result: { applied: true } })
    })

    it('passes through a decline', async () => {
        const { agent } = await ready({ handlers: { insertText: () => ({ applied: false }) } })
        agent.send(ask)
        await tick()
        expect(answerTo(agent)?.result).toEqual({ applied: false })
    })

    it('reports a failing host as an error answer', async () => {
        const { agent } = await ready({
            handlers: {
                insertText: () => {
                    throw new Error('editor gone')
                },
            },
        })
        agent.send(ask)
        await tick()
        expect(answerTo(agent)).toMatchObject({ error: { code: -32603, message: 'editor gone' } })
    })

    it('does not answer as applied unless the handler said true', async () => {
        const { agent } = await ready({
            handlers: { insertText: () => ({ applied: 'yes' }) as never },
        })
        agent.send(ask)
        await tick()
        expect(answerTo(agent)?.result).toEqual({ applied: false })
    })

    it('is method-not-found when the host registered no handler', async () => {
        const { agent } = await ready()
        agent.send(ask)
        await tick()
        expect(answerTo(agent)).toMatchObject({ error: { code: -32601 } })
    })

    it('answers -32602 for a malformed request', async () => {
        const { agent } = await ready({ handlers: { insertText: () => ({ applied: true }) } })
        agent.send({ id: 'srv-1', method: '_saya/insertText', params: { sessionId: 's1' } })
        await tick()
        expect(answerTo(agent)).toMatchObject({ error: { code: -32602 } })
    })
})
