import { describe, expect, it, vi } from 'vitest'
import { tick, type TestAgent } from '../test/support/test-agent'
import { ready, sent } from '../test/support/client-setup'
import type { ReminderAnswer, ReminderRequest } from './saya'
import { parseSayaCapabilities } from './saya'

const R = { id: 'r1', text: 'stretch', kind: 'timer' as const, nextAt: '2027-03-01T09:10:00' }
const now = '2027-03-01T09:00'
const ask = (params: object) => ({ id: 'srv-1', method: '_saya/reminder', params })
const answerTo = (agent: TestAgent) =>
    agent.received.find(f => f.id === 'srv-1' && !('method' in f))

async function answered(params: object, handler: (r: ReminderRequest) => unknown) {
    const spy = vi.fn(handler)
    const { agent } = await ready({
        handlers: { reminder: spy as unknown as () => ReminderAnswer },
    })
    agent.send(ask(params))
    await tick()
    return { spy, answer: answerTo(agent) as { result?: unknown; error?: unknown } }
}

const set = { sessionId: 's1', action: 'set', text: 'stretch', inSeconds: 600 }

describe('the reminders capability', () => {
    it('reads the engine version', () => {
        const caps = parseSayaCapabilities({ saya: { reminders: { version: 1 } } })
        expect(caps.reminders).toEqual({ version: 1 })
        expect(parseSayaCapabilities({ saya: {} }).reminders).toBeUndefined()
    })

    it('is advertised only with a handler', async () => {
        const withIt = await ready({ handlers: { reminder: () => ({ cancelled: false }) } })
        expect(sent(withIt.agent, 'initialize')[0]?.params).toMatchObject({
            clientCapabilities: { _meta: { saya: { reminders: true } } },
        })
        const plain = await ready()
        expect(JSON.stringify(sent(plain.agent, 'initialize')[0])).not.toContain('reminders')
    })

    it('is not there without a handler', async () => {
        const { agent } = await ready()
        agent.send(ask(set))
        await tick()
        expect(answerTo(agent)).toHaveProperty('error')
    })
})

describe('agent requests: _saya/reminder', () => {
    it('hands over a request and answers with only the known fields', async () => {
        const { spy, answer } = await answered(set, () => ({
            reminder: { ...R, chat: 'other', secret: 1 },
            now,
        }))
        expect(spy.mock.calls[0]?.[0]).toEqual(set)
        expect(answer.result).toEqual({ reminder: R, now })
    })

    it('reads each shape of request', async () => {
        for (const good of [
            { sessionId: 's1', action: 'set', inSeconds: 5 },
            { sessionId: 's1', action: 'set', text: 'a', at: '2027-03-01T09:00', repeat: 'weekly' },
            { sessionId: 's1', action: 'list' },
            { sessionId: 's1', action: 'cancel', id: 'r1' },
        ]) {
            const { spy } = await answered(good, () => ({ cancelled: true }))
            expect(spy.mock.calls[0]?.[0]).toEqual(good)
        }
    })

    it('refuses a request it cannot read, without calling the app', async () => {
        for (const bad of [
            { action: 'list' },
            { sessionId: 's1', action: 'run' },
            { ...set, text: 'a'.repeat(201) },
            { ...set, inSeconds: 4 },
            { ...set, inSeconds: 86_401 },
            { ...set, inSeconds: 6.5 },
            { ...set, at: '2027-03-01T09:00' },
            { ...set, repeat: 'daily' },
            { sessionId: 's1', action: 'set', text: 'a' },
            { sessionId: 's1', action: 'set', text: 'a', at: '2027-03-01T09:00:00Z' },
            { sessionId: 's1', action: 'set', at: '2027-03-01T09:00', repeat: 'hourly' },
            { sessionId: 's1', action: 'cancel' },
            { sessionId: 's1', action: 'cancel', id: 'x'.repeat(65) },
        ]) {
            const { spy, answer } = await answered(bad, () => ({ cancelled: true }))
            expect(spy, JSON.stringify(bad)).not.toHaveBeenCalled()
            expect(answer.error).toBeDefined()
        }
    })

    it('bounds what goes back', async () => {
        const long = { ...R, text: 'a'.repeat(500) }
        const list = await answered({ sessionId: 's1', action: 'list' }, () => ({
            reminders: Array.from({ length: 80 }, () => long),
            now,
        }))
        const result = list.answer.result as { reminders: { text: string }[] }
        expect(result.reminders).toHaveLength(50)
        expect(result.reminders[0]?.text).toHaveLength(200)
        const refused = await answered(set, () => ({ refused: 'b'.repeat(900) }))
        expect((refused.answer.result as { refused: string }).refused).toHaveLength(300)
    })

    it('says a failure or an unreadable answer is a refusal, never that it was set', async () => {
        for (const bad of [
            () => {
                throw new Error('/secret/path')
            },
            () => ({}),
            () => ({ reminder: { id: 'r1' }, now }),
            () => undefined,
        ]) {
            const { answer } = await answered(set, bad)
            expect(answer.result).toEqual({ refused: 'SAYA could not do that.' })
        }
    })
})
