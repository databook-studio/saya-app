import { vi } from 'vitest'
import type { RemindersHost, ReminderListing, ReminderView } from '../src/reminders/types'

export const NOW = '2027-03-01T09:00'

export const timer: ReminderView = {
    id: 'r1',
    text: 'tea',
    kind: 'timer',
    byModel: false,
    nextAt: '2027-03-01T09:05:00',
    remainingMs: 299_000,
}

export const daily: ReminderView = {
    id: 'r2',
    text: 'stand up',
    kind: 'reminder',
    repeat: 'daily',
    byModel: false,
    nextAt: '2027-03-02T09:00:00',
    remainingMs: 86_400_000,
}

/** A host over a list the test changes. */
export function remindersHost(...start: ReminderView[]) {
    const state = {
        reminders: start,
        now: NOW,
        readable: true,
        damaged: false,
        elsewhere: false,
        modelMay: true,
    }
    const changed = new Set<() => void>()
    const opened = new Set<(id: string) => void>()
    const change = (reminders: ReminderView[]) => {
        state.reminders = reminders
        changed.forEach(tell => tell())
    }
    const without = (id: string) => change(state.reminders.filter(r => r.id !== id))
    const host = {
        list: vi.fn(async (): Promise<ReminderListing> => ({ ...state })),
        add: vi.fn<RemindersHost['add']>(async (wish, chat, byModel) => {
            const added: ReminderView = {
                id: `r${state.reminders.length + 10}`,
                text: wish.text ?? '',
                kind: wish.inSeconds ? 'timer' : 'reminder',
                byModel: byModel === true,
                nextAt: wish.at ? `${wish.at}:00` : '2027-03-01T09:10:00',
                remainingMs: (wish.inSeconds ?? 60) * 1000,
                ...(chat ? { chat } : {}),
                ...(wish.repeat ? { repeat: wish.repeat } : {}),
            }
            change([...state.reminders, added])
            return added
        }),
        listFor: vi.fn(async (chat: string): Promise<ReminderListing> => ({
            ...state,
            reminders: state.reminders.filter(r => r.chat === chat),
        })),
        cancelFor: vi.fn(async (chat: string, id: string) => {
            if (!state.reminders.some(r => r.id === id && r.chat === chat)) return false
            without(id)
            return true
        }),
        allowModel: vi.fn(async (on: boolean) => {
            state.modelMay = on
            change(state.reminders)
        }),
        cancel: vi.fn(async (id: string) => (without(id), true)),
        done: vi.fn(async (id: string) => (without(id), true)),
        snooze: vi.fn(async (id: string) => (without(id), true)),
        onChange: (tell: () => void) => (changed.add(tell), () => void changed.delete(tell)),
        onOpen: (tell: (id: string) => void) => (opened.add(tell), () => void opened.delete(tell)),
    } satisfies RemindersHost
    return { host, state, change, click: (id: string) => opened.forEach(tell => tell(id)) }
}
