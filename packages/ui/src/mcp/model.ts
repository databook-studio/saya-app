import type { McpEntry, McpKeyRef, McpServerRow } from '@saya/acp-client'
import type { System } from '../utils/platform'

/**
 * A server being added or changed. No key value is ever in it: a typed or pasted value lives in
 * its field until the key store has it, and the draft then names where it is.
 */
export interface Draft {
    /** The saved server's name, when changing one. */
    original?: string
    name: string
    kind: 'program' | 'web'
    command: string
    args: string[]
    url: string
    keys: KeyRow[]
}

/** `new`: a value to store. `keep`: what the saved server reads. `env`: a variable of yours. */
export interface KeyRow {
    id: number
    name: string
    source: 'new' | 'keep' | 'env'
    /** The stored key or environment variable; empty for `new`. */
    ref: string
    from: string
    own: boolean
}

let ids = 0

export const row = (
    name: string,
    source: KeyRow['source'],
    ref = '',
    kept: { from: string; own: boolean } = { from: 'keyring', own: true }
): KeyRow => ({ id: ++ids, name, source, ref, ...kept })

export const emptyDraft = (): Draft => ({
    name: '',
    kind: 'program',
    command: '',
    args: [],
    url: '',
    keys: [],
})

export function draftOf(server: McpServerRow): Draft {
    const rows = server.kind === 'program' ? server.env : server.headers
    return {
        ...emptyDraft(),
        original: server.name,
        name: server.name,
        kind: server.kind,
        ...(server.kind === 'program'
            ? { command: server.command, args: [...server.args] }
            : { url: server.url }),
        keys: rows.map(k => row(k.name, 'keep', k.key, { from: k.from, own: k.ownKey })),
    }
}

/** A short, steady mark for a name too long to keep whole. */
function mark(text: string): string {
    let hash = 0x811c9dc5
    for (const c of text) hash = Math.imul(hash ^ c.codePointAt(0)!, 0x01000193) >>> 0
    return hash.toString(16).padStart(8, '0')
}

/** Where a server's own key is kept: `mcp.<server>.<name>`, as the key store accepts it. */
export function keyName(server: string, field: string): string {
    const full = `mcp.${server}.${field.toLowerCase().replace(/[^a-z0-9_.-]/g, '-')}`
    return full.length <= 64 ? full : `${full.slice(0, 55)}-${mark(field)}`
}

const NAME = /^[a-z0-9_-]{1,32}$/
const localHost = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/

function addressProblem(text: string): string | undefined {
    let url: URL
    try {
        url = new URL(text)
    } catch {
        return 'Enter the web address, starting with https://.'
    }
    if (url.username || url.password || url.search)
        return 'Leave user names, passwords and “?” parts out of the address. Use a header for a key.'
    if (url.protocol === 'https:' || (url.protocol === 'http:' && localHost.test(url.hostname)))
        return undefined
    return 'Use an https address. Plain http is only for a server on this computer.'
}

/** What must be put right before anything is stored or planned. */
export function problemWith(draft: Draft, taken: readonly string[]): string | undefined {
    if (!NAME.test(draft.name) || draft.name.includes('__'))
        return 'Give it a name of up to 32 lowercase letters, digits, “_” or “-”.'
    if (draft.name !== draft.original && taken.includes(draft.name))
        return 'There is already a server with this name.'
    if (draft.kind === 'program' && !draft.command.trim()) return 'Enter the program to run.'
    if (draft.kind === 'web') {
        const problem = addressProblem(draft.url.trim())
        if (problem) return problem
    }
    const names = draft.keys.map(k => k.name.trim())
    if (names.some(n => !n)) return 'Give every key a name.'
    if (new Set(names).size !== names.length) return 'The same key name is used twice.'
    if (draft.keys.some(k => k.source === 'env' && !k.ref.trim()))
        return 'Enter the name of the environment variable.'
    return undefined
}

const WINDOWS_SHIMS = new Set(['npx', 'npm', 'pnpm', 'yarn'])

function reference(server: string, k: KeyRow): McpKeyRef {
    if (k.source === 'env') return { env: k.ref.trim(), chosen: true }
    if (k.source === 'new') return { keyring: keyName(server, k.name.trim()) }
    const chosen = k.own ? {} : { chosen: true as const }
    return k.from === 'env' ? { env: k.ref, ...chosen } : { keyring: k.ref, ...chosen }
}

/** The whole of how the server is reached, as the plan takes it. */
export function entryOf(draft: Draft, system: System): McpEntry {
    const keys = Object.fromEntries(
        draft.keys.map(k => [k.name.trim(), reference(draft.name, k)] as const)
    )
    const some = draft.keys.length > 0
    if (draft.kind === 'web')
        return { name: draft.name, url: draft.url.trim(), ...(some ? { headers: keys } : {}) }
    const command = draft.command.trim()
    return {
        name: draft.name,
        command: system === 'windows' && WINDOWS_SHIMS.has(command) ? `${command}.cmd` : command,
        args: draft.args.filter(a => a !== ''),
        ...(some ? { env: keys } : {}),
    }
}

/** The keys that are not the server's own, in words: each needs its own yes. */
export function borrowed(draft: Draft): string[] {
    return draft.keys
        .filter(k => k.source === 'env' || (k.source === 'keep' && !k.own))
        .map(k =>
            k.source === 'env' || k.from === 'env'
                ? `the environment variable ${k.ref.trim()}`
                : `the stored key ${k.ref}`
        )
}

export type Snippet =
    { draft: Draft; values: Map<number, string>; others: number } | { error: string }

const isMap = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
const isServer = (v: unknown): v is Record<string, unknown> =>
    isMap(v) && (typeof v.command === 'string' || typeof v.url === 'string')

const UNREADABLE = 'This is not a server description SAYA can read. It needs a command or a url.'

/** Reads the usual JSON description of a server. It only fills the form; nothing is saved. */
export function parseSnippet(text: string): Snippet {
    let value: unknown
    try {
        value = JSON.parse(text)
    } catch {
        return { error: 'That is not complete JSON. Copy the whole block, braces included.' }
    }
    if (!isMap(value)) return { error: UNREADABLE }
    const table = isMap(value.mcpServers)
        ? value.mcpServers
        : isServer(value)
          ? { '': value }
          : value
    const found = Object.entries(table).filter((e): e is [string, Record<string, unknown>] =>
        isServer(e[1])
    )
    const first = found[0]
    if (!first) return { error: UNREADABLE }
    const [called, server] = first
    const web = typeof server.command !== 'string'
    const values = new Map<number, string>()
    const given = web ? server.headers : server.env
    const keys = Object.entries(isMap(given) ? given : {}).map(([name, v]) => {
        const variable = /^\$\{(?:env:)?([A-Za-z_][A-Za-z0-9_]*)\}$/.exec(String(v))
        if (variable) return row(name, 'env', variable[1]!)
        const added = row(name, 'new')
        values.set(added.id, String(v))
        return added
    })
    const name = called
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/__+/g, '_')
        .slice(0, 32)
    return {
        draft: {
            ...emptyDraft(),
            name,
            kind: web ? 'web' : 'program',
            command: web ? '' : String(server.command),
            args: !web && Array.isArray(server.args) ? server.args.map(String) : [],
            url: web ? String(server.url) : '',
            keys,
        },
        values,
        others: found.length - 1,
    }
}
