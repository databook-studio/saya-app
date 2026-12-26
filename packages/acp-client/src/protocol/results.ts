import { stopGuardOf, type StopGuard } from './stop-guard'
import { parseDocumentsRead, type DocumentRead } from '../saya/documents'
import { parseHelperFacts, type HelperFacts } from '../saya/helper'
import { spendingStopOf } from '../saya/spending'
import type { SpendingStop } from '../saya/spending-types'
import { plainPath } from './paths'
import { parseSayaCapabilities, type SayaAgentCapabilities } from '../saya/capabilities'
import { parseWorkspaceAccess, type WorkspaceAccess } from '../saya/workspace'
import { parseConfigOptions, type ConfigOption } from './config-options'
import { isObj, Reader } from './guards'

export interface AgentInfo {
    name: string
    title?: string
    version: string
}

export interface AgentCapabilities {
    loadSession: boolean
    prompt: { image: boolean; audio: boolean; embeddedContext: boolean }
    sessions: { list: boolean; close: boolean; delete?: true }
    saya: SayaAgentCapabilities
}

export interface InitializeResult {
    protocolVersion: number
    capabilities: AgentCapabilities
    agentInfo: AgentInfo | undefined
}

export interface SessionMode {
    id: string
    name: string
    description?: string
    /** The engine marks this mode as skipping approvals (`_meta.saya.dangerous`). */
    dangerous?: boolean
}

export interface SessionModes {
    currentModeId: string
    availableModes: SessionMode[]
}

/** What `session/new` and `session/load` answer. */
export interface SessionOpened {
    sessionId: string
    modes: SessionModes | undefined
    configOptions: ConfigOption[]
    /** A helper's record: it has no run, so nothing can be sent to it. */
    readOnly?: { parentSessionId: string | undefined; helper?: HelperFacts }
    /** What the chat can do in its folder; absent when the engine does not say. */
    workspace?: WorkspaceAccess
}

export interface SessionSummary {
    sessionId: string
    cwd: string
    title?: string
    updatedAt?: string
    /** Set on a helper's row: the session that started it. */
    parentSessionId?: string
    /** What the engine saved of that helper. */
    helper?: HelperFacts
}

export const STOP_REASONS = [
    'end_turn',
    'max_tokens',
    'max_turn_requests',
    'refusal',
    'cancelled',
] as const
export type StopReason = (typeof STOP_REASONS)[number]

export function parseInitializeResult(value: unknown): InitializeResult {
    const r = new Reader('initialize')
    const o = r.obj(value, 'result')
    const caps = isObj(o.agentCapabilities) ? o.agentCapabilities : {}
    const prompt = isObj(caps.promptCapabilities) ? caps.promptCapabilities : {}
    const sessions = isObj(caps.sessionCapabilities) ? caps.sessionCapabilities : {}
    let agentInfo: AgentInfo | undefined
    if (o.agentInfo !== undefined && o.agentInfo !== null) {
        const info = r.obj(o.agentInfo, 'result.agentInfo')
        agentInfo = {
            name: r.str(info, 'name', 'result.agentInfo'),
            version: r.str(info, 'version', 'result.agentInfo'),
        }
        const title = r.optStr(info, 'title', 'result.agentInfo')
        if (title !== undefined) agentInfo.title = title
    }
    return {
        protocolVersion: r.num(o, 'protocolVersion', 'result'),
        agentInfo,
        capabilities: {
            loadSession: caps.loadSession === true,
            prompt: {
                image: prompt.image === true,
                audio: prompt.audio === true,
                embeddedContext: prompt.embeddedContext === true,
            },
            sessions: {
                list: isObj(sessions.list),
                close: isObj(sessions.close),
                ...(isObj(sessions.delete) ? { delete: true as const } : {}),
            },
            saya: parseSayaCapabilities(caps._meta),
        },
    }
}

export function parseSessionOpened(method: string, value: unknown, known?: string): SessionOpened {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    let modes: SessionModes | undefined
    if (o.modes !== undefined && o.modes !== null) {
        const m = r.obj(o.modes, 'result.modes')
        modes = {
            currentModeId: r.str(m, 'currentModeId', 'result.modes'),
            availableModes: r.arr(m, 'availableModes', 'result.modes').map((item, i) => {
                const at = `result.modes.availableModes[${i}]`
                const mode = r.obj(item, at)
                const out: SessionMode = {
                    id: r.str(mode, 'id', at),
                    name: r.str(mode, 'name', at),
                }
                const description = r.optStr(mode, 'description', at)
                if (description !== undefined) out.description = description
                if (sayaMeta(mode)?.dangerous === true) out.dangerous = true
                return out
            }),
        }
    }
    const opened: SessionOpened = {
        sessionId: known ?? r.str(o, 'sessionId', 'result'),
        modes,
        configOptions:
            o.configOptions === undefined || o.configOptions === null
                ? []
                : parseConfigOptions(r, o.configOptions, 'result.configOptions'),
    }
    const meta = sayaMeta(o)
    if (meta?.readOnly === true) {
        const parent = meta.parentSessionId
        const helper = parseHelperFacts(meta)
        opened.readOnly = {
            parentSessionId: typeof parent === 'string' ? parent : undefined,
            ...(helper ? { helper } : {}),
        }
    }
    const workspace = parseWorkspaceAccess(o._meta)
    if (workspace) opened.workspace = workspace
    return opened
}

/** `_meta.saya` of a result or a list row, when it is an object. */
const sayaMeta = (o: Record<string, unknown>): Record<string, unknown> | undefined =>
    isObj(o._meta) && isObj(o._meta.saya) ? o._meta.saya : undefined

/** One page of saved sessions, newest first, and where the next one starts. */
export interface SessionPage {
    sessions: SessionSummary[]
    nextCursor?: string
}

export function parseSessionPage(value: unknown): SessionPage {
    const r = new Reader('session/list')
    const next = r.optStr(r.obj(value, 'result'), 'nextCursor', 'result')
    const sessions = parseSessionList(value)
    return next ? { sessions, nextCursor: next } : { sessions }
}

export function parseSessionList(value: unknown): SessionSummary[] {
    const r = new Reader('session/list')
    const o = r.obj(value, 'result')
    return r.arr(o, 'sessions', 'result').map((item, i) => {
        const at = `result.sessions[${i}]`
        const s = r.obj(item, at)
        const summary: SessionSummary = {
            sessionId: r.str(s, 'sessionId', at),
            cwd: plainPath(r.str(s, 'cwd', at)),
        }
        const title = r.optStr(s, 'title', at)
        const updatedAt = r.optStr(s, 'updatedAt', at)
        if (title !== undefined) summary.title = title
        if (updatedAt !== undefined) summary.updatedAt = updatedAt
        const saya = sayaMeta(s)
        if (typeof saya?.parentSessionId === 'string') {
            summary.parentSessionId = saya.parentSessionId
            const helper = parseHelperFacts(saya)
            if (helper) summary.helper = helper
        }
        return summary
    })
}

/** What the provider reported for one prompt (`_meta.saya.turnUsage`). Cost only when sent. */
export interface TurnUsage {
    inputTokens: number
    outputTokens: number
    cost?: { amount: number; currency: string }
}

export interface PromptResult {
    /** Why the turn paused, when a guard paused it. */
    stopped?: StopGuard
    /** The spending limit it paused at, when that was the reason. */
    spending?: SpendingStop
    stopReason: StopReason
    usage?: TurnUsage
    /** The turn this prompt recorded (`_meta.saya.messageId`), when the engine names it. */
    messageId?: string
    /** What the engine read of the documents sent with it. */
    documents?: DocumentRead[]
}

export function parsePromptResult(value: unknown): PromptResult {
    const r = new Reader('session/prompt')
    const o = r.obj(value, 'result')
    const result: PromptResult = { stopReason: r.oneOf(o, 'stopReason', 'result', STOP_REASONS) }
    const usage = parseTurnUsage(o._meta)
    if (usage) result.usage = usage
    const messageId = messageIdOf(o._meta)
    if (messageId) result.messageId = messageId
    const stopped = stopGuardOf(o._meta)
    if (stopped) result.stopped = stopped
    const spending = stopped === 'cost' ? spendingStopOf(o._meta) : undefined
    if (spending) result.spending = spending
    const documents = parseDocumentsRead(o._meta)
    if (documents) result.documents = documents
    return result
}

/** The id `_meta.saya.messageId` names, or undefined. A display aid: a bad one is dropped. */
export function messageIdOf(meta: unknown): string | undefined {
    if (!isObj(meta) || !isObj(meta.saya)) return undefined
    const id = meta.saya.messageId
    return typeof id === 'string' && id !== '' ? id : undefined
}

/** Usage is a display aid: a malformed block is dropped, it never fails the turn. */
function parseTurnUsage(meta: unknown): TurnUsage | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.turnUsage)) return undefined
    const u = meta.saya.turnUsage
    const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
    if (!finite(u.inputTokens) || !finite(u.outputTokens)) return undefined
    const usage: TurnUsage = { inputTokens: u.inputTokens, outputTokens: u.outputTokens }
    const c = u.cost
    if (isObj(c) && finite(c.amount) && typeof c.currency === 'string') {
        usage.cost = { amount: c.amount, currency: c.currency }
    }
    return usage
}

export function parseConfigOptionsResult(value: unknown): ConfigOption[] {
    const r = new Reader('session/set_config_option')
    return parseConfigOptions(r, r.obj(value, 'result').configOptions, 'result.configOptions')
}

export type { StopGuard }
