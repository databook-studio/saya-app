/** What the scripted engine says about titles, turn usage and session details. Invented data. */

import { PAGES_META } from './script-pages'

/** `agentCapabilities._meta.saya`, as the engine advertises it. */
export const SAYA_META = {
    sessionDetails: { maxInstructionFiles: 64, maxSkills: 256, maxDescriptionChars: 200 },
    askUser: { maxQuestionChars: 1000, maxOptions: 6 },
    contextAttach: { maxItems: 8, maxItemBytes: 16384, maxTotalBytes: 65536 },
    forkSession: { messageIds: 'msg-<n>' },
    rewind: { scopes: ['conversation', 'files', 'both'], beforeFirst: 'msg-0' },
    childSessions: { maxChildren: 64 },
    jobs: { maxOutputBytes: 65536, maxJobs: 12, maxCommandChars: 200 },
    setup: { version: 2 },
    ...PAGES_META,
}

/** The context size after a turn: the first reports 35%, later ones fill the window. */
export const usedAfter = (turns: number): number => 70_000 + Math.max(0, turns - 1) * 45_000

/** After `/compact` the older turns are summarised. */
export const COMPACTED_USED = 30_000

/** The first question, one line, at most 80 characters, as the engine words it. */
export function titleFrom(prompt: string): string {
    const line = prompt.replace(/\s+/g, ' ').trim()
    return line.length > 80 ? `${line.slice(0, 79)}…` : line
}

/** `_meta.saya.turnUsage` of a prompt result. */
export const TURN_USAGE = {
    inputTokens: 1200,
    outputTokens: 340,
    cost: { amount: 0.0021, currency: 'USD' },
}

export function detailsFor(used: number, memory: object = { enabled: true, mode: 'assisted' }) {
    return {
        instructionFiles: [
            { path: 'AGENTS.md', bytes: 1840 },
            { path: '/home/you/.saya/AGENTS.md', bytes: 312 },
        ],
        skills: [
            { name: 'summarise', description: 'Summarises notes into a short list' },
            { name: 'tidy', description: 'Tidies a draft without changing its meaning' },
        ],
        context: {
            windowTokens: 200_000,
            usedTokens: used,
            parts: [
                { kind: 'instructions', tokens: 620, estimated: true },
                { kind: 'skills', tokens: 180, estimated: true },
                { kind: 'messages', tokens: Math.max(0, used - 800), estimated: true },
            ],
        },
        memory,
        hooks: [
            {
                event: 'pre_tool_use',
                matcher: 'shell',
                command: './scripts/check.sh',
                source: 'project',
            },
            { event: 'stop', command: 'say "saya is done"', source: 'user' },
        ],
    }
}

const SIZE = 200_000
export const usage = (used: number) => ({ sessionUpdate: 'usage_update', used, size: SIZE })
/** About 35% of the context window: what recorded chats report. */
export const USAGE = usage(70_000)

export const INIT = {
    protocolVersion: 1,
    agentInfo: { name: 'saya', title: 'Saya', version: 'playground' },
    authMethods: [],
    agentCapabilities: {
        loadSession: true,
        promptCapabilities: { audio: false, embeddedContext: true, image: true },
        sessionCapabilities: { close: {}, list: {} },
        _meta: { saya: SAYA_META },
    },
}

export type Frame = Record<string, unknown>
export type Params = Record<string, unknown>

/** One prompt in flight: set by a cancel, and woken when it should stop waiting. */
export interface Turn {
    cancelled: boolean
    wake: () => void
}
