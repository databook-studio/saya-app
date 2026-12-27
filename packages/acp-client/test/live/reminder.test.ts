import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { ReminderAnswer, ReminderEntry, ReminderRequest } from '../../src'
import { startProvider, type FakeProvider, type Step } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/**
 * The model sets, lists and stops reminders through the engine; the app's side here is a small
 * list in memory, so what is checked is what crosses the wire in both directions.
 */
const bin = process.env.SAYA_BIN
const NOW = '2026-01-02T09:00'

describe.skipIf(!bin)('live engine, timers and reminders (needs SAYA_BIN)', () => {
    const steps: Step[] = []
    const asked: ReminderRequest[] = []
    const kept: ReminderEntry[] = []
    const permissions: string[] = []
    let refusal: string | undefined
    let provider: FakeProvider
    let engine: LiveEngine
    let sessionId = ''
    let advertised = false

    const reminder = (request: ReminderRequest): ReminderAnswer => {
        asked.push(request)
        if (refusal) return { refused: refusal }
        if (request.action === 'list') return { reminders: [...kept], now: NOW }
        if (request.action === 'cancel') {
            const at = kept.findIndex(entry => entry.id === request.id)
            if (at >= 0) kept.splice(at, 1)
            return { cancelled: at >= 0 }
        }
        const entry: ReminderEntry = {
            id: `r${asked.length}`,
            text: request.text ?? 'Timer',
            kind: request.inSeconds === undefined ? 'reminder' : 'timer',
            nextAt: request.at ? `${request.at}:00` : '2026-01-02T09:10:00',
            ...(request.repeat ? { repeat: request.repeat } : {}),
        }
        kept.push(entry)
        return { reminder: entry, now: NOW }
    }

    beforeAll(async () => {
        provider = await startProvider(steps)
        engine = startEngine(bin as string, 'reminder', {
            modelBaseUrl: provider.baseUrl,
            handlers: { reminder },
        })
        await engine.client.initialize()
        advertised = engine.client.capabilities?.saya.reminders !== undefined
        engine.client.onPermissionRequest(async request => {
            permissions.push(request.toolCall.title ?? '')
            return { outcome: 'cancelled' }
        })
        sessionId = (await engine.client.newSession({ cwd: engine.workspace })).sessionId
    })
    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    /** One turn in which the model calls the tool once; returns what the model was told. */
    async function call(args: Record<string, unknown>) {
        steps.push({ tool: 'reminder', args }, { text: 'Done.' })
        await engine.client.prompt(sessionId, 'Remind me about this.')
        const { messages } = JSON.parse(provider.requests.at(-1)!.body) as {
            messages: { role: string; content: unknown }[]
        }
        return String(messages.filter(m => m.role === 'tool').at(-1)!.content)
    }

    it('is offered to the model and sets a timer the app can read', async ({ skip }) => {
        if (!advertised) skip()
        const told = await call({ action: 'set', in_seconds: 600, text: 'Stretch' })
        expect(provider.requests.at(-1)!.tools).toContain('reminder')
        expect(asked.at(-1)).toEqual({ sessionId, action: 'set', text: 'Stretch', inSeconds: 600 })
        expect(told).toContain('Stretch')
        expect(told).toContain('2026-01-02T09:10:00')
    })

    it('sets a repeating reminder at a local time', async ({ skip }) => {
        if (!advertised) skip()
        await call({ action: 'set', at: '2026-01-05T08:30', repeat: 'weekdays', text: 'Standup' })
        expect(asked.at(-1)).toEqual({
            sessionId,
            action: 'set',
            text: 'Standup',
            at: '2026-01-05T08:30',
            repeat: 'weekdays',
        })
    })

    it('lists them, stops one and hears when there is nothing to stop', async ({ skip }) => {
        if (!advertised) skip()
        const listed = await call({ action: 'list' })
        expect(asked.at(-1)).toEqual({ sessionId, action: 'list' })
        expect(listed).toContain('Stretch')
        expect(listed).toContain('Standup')
        const id = kept[0]!.id
        expect(await call({ action: 'cancel', id })).toMatch(/cancel/i)
        expect(asked.at(-1)).toEqual({ sessionId, action: 'cancel', id })
        expect(kept.map(entry => entry.text)).toEqual(['Standup'])
        const again = await call({ action: 'cancel', id })
        expect(again).not.toEqual(listed)
        expect(kept).toHaveLength(1)
    })

    it('passes the app’s refusal to the model', async ({ skip }) => {
        if (!advertised) skip()
        refusal = 'Reminders are turned off.'
        expect(await call({ action: 'list' })).toContain('Reminders are turned off.')
        refusal = undefined
    })

    it('never asks the person for permission', ({ skip }) => {
        if (!advertised) skip()
        expect(permissions).toEqual([])
    })
})

describe.skipIf(!bin)('live engine, an app without reminders (needs SAYA_BIN)', () => {
    it('offers the model no reminder tool', async () => {
        const provider = await startProvider([])
        const engine = startEngine(bin as string, 'no-reminder', {
            modelBaseUrl: provider.baseUrl,
        })
        await engine.client.initialize()
        const { sessionId } = await engine.client.newSession({ cwd: engine.workspace })
        await engine.client.prompt(sessionId, 'Remind me in ten minutes.')
        expect(provider.requests.at(-1)!.tools).not.toContain('reminder')
        await engine.stop()
        await provider.stop()
    })
})
