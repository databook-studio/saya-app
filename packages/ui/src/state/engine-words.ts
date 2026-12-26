/**
 * The engine also writes for the terminal. A paused turn is put into the app's own words, by
 * the reason the engine names, and its commands are never shown.
 */
import type { StopGuard, StopReason } from '@saya/acp-client'

type Stop = { text: string; resume: boolean }

/** The app's words for each guard the engine names. */
export const PAUSED: Record<StopGuard, Stop> = {
    noProgress: { text: 'SAYA paused: it was not making progress.', resume: true },
    repeating: { text: 'SAYA paused: it kept getting the same result.', resume: true },
    wallClock: { text: 'SAYA paused: it reached the time limit for one go.', resume: true },
    cost: { text: 'SAYA stopped: it reached the spending limit.', resume: false },
    limit: { text: 'SAYA paused: it reached a limit.', resume: true },
}

/** An engine without reasons (0.5.11) only says it in words, so those are matched. */
const GUARDS: readonly [RegExp, Stop][] = [
    [
        /^(no progress for \d+ of \d+ turns \(|no material progress for \d+ calls;)/,
        { text: 'SAYA paused: it was not making progress.', resume: true },
    ],
    [
        /^\S+ returned the same result \d+ times in a row;/,
        { text: 'SAYA paused: it kept getting the same result.', resume: true },
    ],
    [
        /^the job ran \d+s, at its /,
        { text: 'SAYA paused: it reached the time limit for one go.', resume: true },
    ],
    [
        /^provider-reported cost reached /,
        { text: 'SAYA stopped: it reached the spending limit.', resume: false },
    ],
    [
        /^the \S+ backstop was reached/,
        { text: 'SAYA stopped: it reached a safety limit.', resume: false },
    ],
]

/** The reply's extra piece of text that says a guard ended the turn, when that is what it is. */
export function guardStop(text: string): Stop | undefined {
    if (!text.startsWith('stopped: ')) return undefined
    const why = text.slice('stopped: '.length)
    return GUARDS.find(([shape]) => shape.test(why))?.[1]
}

/** A command of the terminal app, or one of its settings keys. */
const TERMINAL =
    /`saya [^`]*`|\bsaya (job|config|setup|run|start|sessions|coding|mcp|update)\b|\blimits\.[a-z_]+|(^|\s)\/(model|resume|compact|rotate|clear|continue)(?=$|[\s.,;])/

/** An engine sentence without the parts that only make sense in a terminal. */
export function inAppWords(message: string): string {
    if (!TERMINAL.test(message)) return message
    const kept = message
        .split(/(?<=[.;])\s+/)
        .filter(part => !TERMINAL.test(part))
        .join(' ')
        .replace(/[\s;,]+$/, '')
    if (!kept) return 'Something went wrong.'
    return kept.endsWith('.') ? kept : `${kept}.`
}

/** What the app says when a turn ends for a reason of its own. */
export const STOP_NOTICES: Partial<Record<StopReason, string>> = {
    max_tokens: 'The reply stopped because it reached the length limit.',
    max_turn_requests: 'The reply stopped because it reached the limit on model requests.',
    refusal: 'The model declined to continue.',
    cancelled: 'Stopped.',
}

/** What the engine calls itself, with the product spelled as everywhere else in the app. */
export function productName(info: { title?: string; name?: string } | undefined): string {
    const said = info?.title ?? info?.name ?? 'SAYA'
    return /^saya$/i.test(said) ? 'SAYA' : said
}
