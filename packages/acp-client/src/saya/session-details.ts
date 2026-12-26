import { isObj, Reader } from '../protocol/guards'

export const SESSION_DETAILS_METHOD = '_saya/sessionDetails'

export interface ContextPart {
    kind: string
    tokens: number
    /** The engine labels every part a rough estimate. */
    estimated: boolean
}

export interface ContextBreakdown {
    windowTokens: number
    /** Absent until the provider has reported an input size. */
    usedTokens?: number
    parts: ContextPart[]
}

/** What the open session loaded: instruction files, skills, context and memory. */
export interface SessionDetails {
    instructionFiles: { path: string; bytes: number }[]
    skills: { name: string; description: string }[]
    /** Null when the model's window is not known. */
    context: ContextBreakdown | null
    memory: {
        enabled: boolean
        mode: string
        items: MemoryItem[]
        /** Whether chats read and write `MEMORY.md`; absent on an older engine. */
        choices?: boolean
        /** `MEMORY.md`'s absolute path. */
        file?: string
    }
    /** The servers in `[mcp_servers]`, in configuration order. Empty when none or not offered. */
    mcpServers: McpServer[]
    /** The user's hooks, read-only. Omitted by the engine when there are none. */
    hooks?: HookEntry[]
}

/** The most hooks and command characters the engine sends; this side keeps the same bounds. */
const MAX_HOOKS = 50
const MAX_HOOK_COMMAND = 200

/** One hook the engine runs around its own events. The app only lists it. */
export interface HookEntry {
    event: string
    matcher?: string
    command: string
    source: 'user' | 'project'
}

/** One remembered line; the text is one line the engine already cut. */
export interface MemoryItem {
    id: string
    text: string
    /** Absent on an older engine, whose lines are all the folder's. */
    scope?: MemoryScope
}

export type MemoryScope = 'everywhere' | 'project'

export function parseMemoryItem(r: Reader, value: unknown, at: string): MemoryItem {
    const m = r.obj(value, at)
    const item: MemoryItem = { id: r.str(m, 'id', at), text: r.str(m, 'text', at) }
    if (m.scope === 'everywhere' || m.scope === 'project') item.scope = m.scope
    return item
}

export interface McpServer {
    name: string
    /** `connected`, `starting`, `failed` or `disabled`; anything else is kept as sent. */
    status: string
    tools: number
    /** One redacted line, only on a failed server. */
    error?: string
    /** The chat is without it, or has lost it, until the person signs in. */
    needsSignIn?: true
    /** It failed because it did not answer in time; it may only be slow to start. */
    timedOut?: true
}

export function parseSessionDetails(value: unknown): SessionDetails {
    const r = new Reader(SESSION_DETAILS_METHOD)
    const o = r.obj(value, 'result')
    const memory = isObj(o.memory) ? o.memory : {}
    return {
        instructionFiles: r.arr(o, 'instructionFiles', 'result').map((item, i) => {
            const at = `result.instructionFiles[${i}]`
            const f = r.obj(item, at)
            return { path: r.str(f, 'path', at), bytes: r.num(f, 'bytes', at) }
        }),
        skills: r.arr(o, 'skills', 'result').map((item, i) => {
            const at = `result.skills[${i}]`
            const s = r.obj(item, at)
            return {
                name: r.str(s, 'name', at),
                description: r.optStr(s, 'description', at) ?? '',
            }
        }),
        context: isObj(o.context) ? parseContext(r, o.context) : null,
        memory: parseMemory(r, memory),
        mcpServers: (r.optArr(o, 'mcpServers', 'result') ?? []).map((item, i) => {
            const at = `result.mcpServers[${i}]`
            const s = r.obj(item, at)
            const server: McpServer = {
                name: r.str(s, 'name', at),
                status: r.str(s, 'status', at),
                tools: r.optNum(s, 'tools', at) ?? 0,
            }
            const error = r.optStr(s, 'error', at)
            if (error !== undefined) server.error = error
            if (s.needsSignIn === true) server.needsSignIn = true
            if (s.timedOut === true) server.timedOut = true
            return server
        }),
        ...hooksOf(r, o),
    }
}

function parseMemory(r: Reader, memory: Record<string, unknown>): SessionDetails['memory'] {
    const out: SessionDetails['memory'] = {
        enabled: memory.enabled === true,
        mode: r.optStr(memory, 'mode', 'result.memory') ?? 'off',
        items: (r.optArr(memory, 'items', 'result.memory') ?? []).map((item, i) =>
            parseMemoryItem(r, item, `result.memory.items[${i}]`)
        ),
    }
    if (typeof memory.choices === 'boolean') out.choices = memory.choices
    const file = r.optStr(memory, 'file', 'result.memory')
    if (file !== undefined) out.file = file
    return out
}

function hooksOf(r: Reader, o: Record<string, unknown>): { hooks?: HookEntry[] } {
    const raw = r.optArr(o, 'hooks', 'result')
    return raw === undefined ? {} : { hooks: readHooks(r, raw) }
}

/** The `hooks` list of a session's details; the event is the engine's own config spelling. */
export function parseHooks(value: unknown): HookEntry[] {
    const r = new Reader(SESSION_DETAILS_METHOD)
    return readHooks(r, Array.isArray(value) ? value : r.fail('result.hooks', 'an array'))
}

function readHooks(r: Reader, raw: unknown[]): HookEntry[] {
    return raw.slice(0, MAX_HOOKS).map((item, i) => {
        const at = `result.hooks[${i}]`
        const h = r.obj(item, at)
        const hook: HookEntry = {
            event: r.str(h, 'event', at),
            command: r.str(h, 'command', at).slice(0, MAX_HOOK_COMMAND),
            source: h.source === 'project' ? 'project' : 'user',
        }
        const matcher = r.optStr(h, 'matcher', at)
        if (matcher !== undefined) hook.matcher = matcher
        return hook
    })
}

function parseContext(r: Reader, c: Record<string, unknown>): ContextBreakdown {
    const at = 'result.context'
    const out: ContextBreakdown = {
        windowTokens: r.num(c, 'windowTokens', at),
        parts: r.arr(c, 'parts', at).map((item, i) => {
            const p = r.obj(item, `${at}.parts[${i}]`)
            return {
                kind: r.str(p, 'kind', `${at}.parts[${i}]`),
                tokens: r.num(p, 'tokens', `${at}.parts[${i}]`),
                estimated: p.estimated === true,
            }
        }),
    }
    const used = r.optNum(c, 'usedTokens', at)
    if (used !== undefined) out.usedTokens = used
    return out
}
