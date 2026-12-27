import { beforeEach, describe, expect, it, vi } from 'vitest'
import { reminderHost } from './reminders'

const invoke = vi.fn(async (_command: string, _args?: unknown): Promise<unknown> => true)
const heard = new Map<string, (event: { payload: unknown }) => void>()
const off = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({
    invoke: (command: string, args?: unknown) => invoke(command, args),
}))
vi.mock('@tauri-apps/api/event', () => ({
    listen: async (name: string, handler: (event: { payload: unknown }) => void) => {
        heard.set(name, handler)
        return off
    },
}))

const settled = () => new Promise(resolve => setTimeout(resolve, 0))

beforeEach(() => {
    invoke.mockClear()
    heard.clear()
    off.mockClear()
})

describe('the reminders host', () => {
    it('calls the shell by name', async () => {
        await reminderHost.list()
        await reminderHost.add({ inSeconds: 60 })
        await reminderHost.add({ text: 'a', at: '2027-03-01T09:00' }, 's1', true)
        await reminderHost.cancel('r1')
        await reminderHost.done('r1')
        await reminderHost.snooze('r1')
        await reminderHost.listFor('s1')
        await reminderHost.cancelFor('s1', 'r1')
        expect(invoke.mock.calls).toEqual([
            ['reminders_list', undefined],
            ['reminders_add', { wish: { inSeconds: 60 }, chat: null, byModel: false }],
            [
                'reminders_add',
                { wish: { text: 'a', at: '2027-03-01T09:00' }, chat: 's1', byModel: true },
            ],
            ['reminders_cancel', { id: 'r1' }],
            ['reminders_done', { id: 'r1' }],
            ['reminders_snooze', { id: 'r1' }],
            ['reminders_chat_list', { chat: 's1' }],
            ['reminders_chat_cancel', { chat: 's1', id: 'r1' }],
        ])
    })

    it('says to read again when the list changes, and once when it starts listening', async () => {
        const changed = vi.fn()
        const stop = reminderHost.onChange(changed)
        await settled()
        expect(changed).toHaveBeenCalledTimes(1)
        heard.get('reminders://changed')!({ payload: null })
        expect(changed).toHaveBeenCalledTimes(2)
        stop()
        expect(off).toHaveBeenCalled()
    })

    it('passes a clicked notification’s id on', async () => {
        const opened = vi.fn()
        reminderHost.onOpen!(opened)
        await settled()
        const click = heard.get('reminder://open')!
        click({ payload: 'r1' })
        click({ payload: '' })
        click({ payload: 7 })
        click({ payload: 'x'.repeat(300) })
        expect(opened.mock.calls).toEqual([['r1'], ['']])
    })
})
