/**
 * `_saya/reminder`: the model asks the app to set, list or stop a timer or a reminder. The app
 * owns the list and the clock; both directions are read field by field and bounded here.
 */
import { ProtocolError } from '../protocol/errors'
import { isObj } from '../protocol/guards'

export const REMINDER_METHOD = '_saya/reminder'

export const MAX_REMINDER_TEXT = 200
export const MAX_LISTED_REMINDERS = 50
const MAX_REFUSAL = 300
const MAX_ID = 64
const MIN_SECONDS = 5
const MAX_SECONDS = 86_400

export type ReminderRepeat = 'daily' | 'weekdays' | 'weekly' | 'monthly'
const REPEATS: readonly unknown[] = ['daily', 'weekdays', 'weekly', 'monthly']

export interface ReminderRequest {
    sessionId: string
    action: 'set' | 'list' | 'cancel'
    text?: string
    inSeconds?: number
    /** Local wall time `YYYY-MM-DDTHH:MM`. */
    at?: string
    repeat?: ReminderRepeat
    id?: string
}

export interface ReminderEntry {
    id: string
    text: string
    kind: 'timer' | 'reminder'
    /** Local wall time `YYYY-MM-DDTHH:MM:SS`. */
    nextAt: string
    repeat?: ReminderRepeat
}

export type ReminderAnswer =
    | { reminder: ReminderEntry; now: string }
    | { reminders: ReminderEntry[]; now: string }
    | { cancelled: boolean }
    | { refused: string }

export interface ReminderContext {
    signal: AbortSignal
}

export type ReminderHandler = (
    request: ReminderRequest,
    context: ReminderContext
) => ReminderAnswer | Promise<ReminderAnswer>

const bad = (what: string): never => {
    throw new ProtocolError(`${REMINDER_METHOD}: ${what}`)
}

const textOf = (value: unknown, max: number): string | undefined =>
    typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined

const WALL = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/
const WALL_SECONDS = /^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/

export function parseReminderRequest(params: unknown): ReminderRequest {
    if (!isObj(params)) return bad('params')
    const sessionId = textOf(params.sessionId, 200) ?? bad('sessionId')
    const { action } = params
    if (action === 'list') return { sessionId, action }
    if (action === 'cancel') {
        return { sessionId, action, id: textOf(params.id, MAX_ID) ?? bad('id') }
    }
    if (action !== 'set') return bad('action')
    const request: ReminderRequest = { sessionId, action }
    if (params.text !== undefined) {
        request.text = textOf(params.text, MAX_REMINDER_TEXT) ?? bad('text')
    }
    const { inSeconds, at, repeat } = params
    if ((inSeconds === undefined) === (at === undefined)) return bad('inSeconds or at')
    if (inSeconds !== undefined) {
        const whole = typeof inSeconds === 'number' && Number.isInteger(inSeconds)
        if (!whole || inSeconds < MIN_SECONDS || inSeconds > MAX_SECONDS) return bad('inSeconds')
        if (repeat !== undefined) return bad('repeat')
        request.inSeconds = inSeconds
        return request
    }
    if (typeof at !== 'string' || !WALL.test(at)) return bad('at')
    request.at = at
    if (repeat !== undefined) {
        if (!REPEATS.includes(repeat)) return bad('repeat')
        request.repeat = repeat as ReminderRepeat
    }
    return request
}

function entry(value: unknown): ReminderEntry {
    if (!isObj(value)) return bad('reminder')
    const { kind, nextAt, repeat, text } = value
    if (kind !== 'timer' && kind !== 'reminder') return bad('kind')
    if (typeof nextAt !== 'string' || !WALL_SECONDS.test(nextAt)) return bad('nextAt')
    if (typeof text !== 'string') return bad('text')
    return {
        id: textOf(value.id, MAX_ID) ?? bad('id'),
        text: text.slice(0, MAX_REMINDER_TEXT),
        kind,
        nextAt,
        ...(REPEATS.includes(repeat) ? { repeat: repeat as ReminderRepeat } : {}),
    }
}

const FAILED = { refused: 'SAYA could not do that.' } as const

/** Whatever the handler returned, as the wire answer. Anything unreadable is a refusal. */
export function reminderWire(answer: unknown): ReminderAnswer {
    try {
        if (!isObj(answer)) return FAILED
        const refused = textOf(answer.refused, Number.MAX_SAFE_INTEGER)
        if (refused !== undefined) return { refused: refused.slice(0, MAX_REFUSAL) }
        if (typeof answer.cancelled === 'boolean') return { cancelled: answer.cancelled }
        const now =
            typeof answer.now === 'string' && WALL.test(answer.now) ? answer.now : bad('now')
        if (Array.isArray(answer.reminders)) {
            return {
                reminders: answer.reminders.slice(0, MAX_LISTED_REMINDERS).map(entry),
                now,
            }
        }
        return { reminder: entry(answer.reminder), now }
    } catch {
        return FAILED
    }
}
