import { describe, expect, it } from 'vitest'
import { reminderAnswers } from '../src/reminders/answers'
import { ReminderLog, requestKey, rowKey } from '../src/reminders/log'
import { daily, NOW, remindersHost, timer } from './reminders-host'

const signal = new AbortController().signal
const set = { sessionId: 's1', action: 'set' as const, text: 'tea', inSeconds: 300 }

function make(on = true, ...start: Parameters<typeof remindersHost>) {
    const fake = remindersHost(...start)
    const log = new ReminderLog()
    const answer = reminderAnswers(fake.host, async () => on, log)
    return { ...fake, log, ask: (r: Parameters<typeof answer>[0]) => answer(r, { signal }) }
}

describe('what the model asks for', () => {
    it('sets one for its chat, marked as the model’s, and notes it for the card', async () => {
        const { ask, host, log } = make()
        const answer = await ask(set)
        expect(host.add).toHaveBeenCalledWith({ text: 'tea', inSeconds: 300 }, 's1', true)
        expect(answer).toEqual({
            reminder: { id: 'r10', text: 'tea', kind: 'timer', nextAt: '2027-03-01T09:10:00' },
            now: NOW,
        })
        expect(log.of('s1').map(r => r.item?.id)).toEqual(['r10'])
        expect(log.of('other')).toEqual([])
    })

    it('lists what is waiting, soonest first', async () => {
        const gone = { ...timer, id: 'r9', nextAt: undefined, due: { at: 0, missed: false } }
        const { ask } = make(true, daily, gone, timer)
        const answer = await ask({ sessionId: 's1', action: 'list' })
        expect(answer).toMatchObject({ reminders: [{ id: 'r1' }, { id: 'r2' }], now: NOW })
    })

    it('stops one and notes what it was', async () => {
        const { ask, host, log } = make(true, daily)
        expect(await ask({ sessionId: 's1', action: 'cancel', id: 'r2' })).toEqual({
            cancelled: true,
        })
        expect(host.cancel).toHaveBeenCalledWith('r2')
        expect(log.of('s1')[0]?.item?.text).toBe('stand up')
    })

    it('refuses everything while the setting is off', async () => {
        const { ask, host } = make(false)
        expect(await ask(set)).toEqual({
            refused: 'Reminders set by the model are turned off in SAYA.',
        })
        expect(host.add).not.toHaveBeenCalled()
    })

    it('passes the app’s own sentence on when it refuses', async () => {
        const { ask, host, log } = make()
        host.add.mockRejectedValueOnce({ kind: 'denied', message: 'That time is in the past.' })
        expect(await ask(set)).toEqual({ refused: 'That time is in the past.' })
        expect(log.of('s1')).toEqual([])
    })

    it('matches a tool call to what was asked', () => {
        const rawInput = { action: 'set', text: 'tea', in_seconds: 300 }
        expect(rowKey(rawInput)).toBe(requestKey(set))
        expect(rowKey({ ...rawInput, in_seconds: 301 })).not.toBe(requestKey(set))
        expect(rowKey({ action: 'list' })).toBeUndefined()
        expect(rowKey('nonsense')).toBeUndefined()
    })
})
