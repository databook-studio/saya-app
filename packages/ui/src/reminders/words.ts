/** How times read. Wall times come from the app as `YYYY-MM-DDTHH:MM`; no zone rules here. */
import type { ReminderRepeat } from '@saya/acp-client'

const MONTHS = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
]

/** The calendar day after `date` (`YYYY-MM-DD`), counted without a time zone. */
function dayAfter(date: string): string {
    const next = new Date(`${date}T00:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    return next.toISOString().slice(0, 10)
}

export function whenWords(at: string, now: string): string {
    const date = at.slice(0, 10)
    const time = at.slice(11, 16)
    const today = now.slice(0, 10)
    if (date === today) return `Today ${time}`
    if (date === dayAfter(today)) return `Tomorrow ${time}`
    const year = date.slice(0, 4) === today.slice(0, 4) ? '' : ` ${date.slice(0, 4)}`
    return `${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}${year} ${time}`
}

export function countdown(ms: number): string {
    const all = Math.ceil(ms / 1000)
    const two = (n: number) => String(n).padStart(2, '0')
    const hours = Math.floor(all / 3600)
    const minutes = Math.floor((all % 3600) / 60)
    const seconds = two(all % 60)
    return hours ? `${hours}:${two(minutes)}:${seconds}` : `${minutes}:${seconds}`
}

export const REPEAT_WORDS: Record<ReminderRepeat, string> = {
    daily: 'Every day',
    weekdays: 'Monday to Friday',
    weekly: 'Every week',
    monthly: 'Every month',
}

/** When a due one was due, on this computer's clock. */
export function dueWords(at: number, missed: boolean): string {
    const date = new Date(at)
    const two = (n: number) => String(n).padStart(2, '0')
    const time = `${two(date.getHours())}:${two(date.getMinutes())}`
    if (!missed) return `Due at ${time}`
    return `Missed: it was due on ${date.getDate()} ${MONTHS[date.getMonth()]} at ${time}`
}
