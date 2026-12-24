import type { McpEntry, McpKeyRef, McpServerRow, McpStatement } from '@saya/acp-client'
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

/**
 * What would be lost or empty before the engine could see it. Everything else (names, commands,
 * addresses, key references) is judged by the engine's plan, and its refusal is shown.
 */
export function incomplete(draft: Draft, values: ReadonlyMap<number, string>): string | undefined {
    const names = draft.keys.map(k => k.name.trim())
    if (new Set(names).size !== names.length) return 'The same key name is used twice.'
    const empty = draft.keys.find(k => k.source === 'new' && !values.get(k.id))
    return empty ? `Give a value for ${empty.name.trim() || 'the key'}.` : undefined
}

/**
 * Names for the typed values, none over a key the saved server reads (that one stays until
 * Save). `next` is the draft once they are stored.
 */
export function named(draft: Draft, used: readonly string[]) {
    const store: { id: number; name: string }[] = []
    const keys = draft.keys.map(k => {
        if (k.source !== 'new') return k
        let name = keyName(draft.name, k.name.trim())
        for (let n = 2; used.includes(name); n++)
            name = keyName(draft.name, `${k.name.trim()}.${n}`)
        store.push({ id: k.id, name })
        return { ...row(k.name, 'keep', name), id: k.id }
    })
    return { next: { ...draft, keys }, store }
}

// The engine looks a bare name up as a `.exe` only; these ship as `.cmd` on Windows.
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

/** The keys the engine's statement says are not the server's own: each needs its own yes. */
export function notItsOwn(statement: McpStatement | undefined): string[] {
    if (!statement) return []
    const rows = statement.kind === 'program' ? statement.env : statement.headers
    return rows
        .filter(k => !k.ownKey)
        .map(k => `${k.from === 'env' ? 'the environment variable' : 'the stored key'} ${k.key}`)
}
