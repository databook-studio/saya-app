import { emptyDraft, row, type Draft } from './model'

export type Snippet =
    | {
          draft: Draft
          values: Map<number, string>
          others: number
          /** What the form has no box for, in words. */
          left?: string
      }
    | { error: string }

const isMap = (v: unknown): v is Record<string, unknown> =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
const isServer = (v: unknown): v is Record<string, unknown> =>
    isMap(v) && (typeof v.command === 'string' || typeof v.url === 'string')

/** The ways a description says that people sign in to the server. */
const signsIn = ({ auth, oauth }: Record<string, unknown>) =>
    auth === 'oauth' || (isMap(auth) && auth.type === 'oauth') || oauth === true || isMap(oauth)

/** The names descriptions use for what an app registered at the provider signs in with. */
const CLIENT_ID = /^(oauth_?)?client_?id$/i
const CLIENT_SECRET = /^(oauth_?)?client_?secret$/i

/** Says what is left out of the form, never its value: a secret may be on the clipboard. */
function leftOut(server: Record<string, unknown>, name: string): string | undefined {
    const places = [server, server.oauth, server.auth].filter(isMap)
    const has = (key: RegExp) =>
        places.some(place =>
            Object.entries(place).some(([k, v]) => key.test(k) && typeof v === 'string' && v !== '')
        )
    const id = has(CLIENT_ID)
    const secret = has(CLIENT_SECRET)
    if (!id && !secret) return undefined
    const what = id && secret ? 'client ID and client secret' : id ? 'client ID' : 'client secret'
    const were = id && secret ? 'were' : 'was'
    const keys = [id && 'oauth_client_id', secret && 'oauth_client_secret'].filter(Boolean)
    return `Its ${what} ${were} left out: this form has no box for that. If signing in needs it, save the server, then add ${keys.join(' and ')} under [mcp_servers.${name || 'its name'}] in your settings file.`
}

const UNREADABLE = 'This is not a server description SAYA can read. It needs a command or a url.'

/**
 * Reads the usual JSON description of a server into the form's boxes, and decides nothing.
 * Every variable or header value is held as a key for the key store, never put in a plan; the
 * person can change a row to name an environment variable instead.
 */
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
    const [name, server] = first
    const web = typeof server.command !== 'string'
    const values = new Map<number, string>()
    const given = web ? server.headers : server.env
    const keys = Object.entries(isMap(given) ? given : {}).map(([field, v]) => {
        const added = row(field, 'new')
        values.set(added.id, String(v))
        return added
    })
    const left = leftOut(server, name)
    return {
        ...(left ? { left } : {}),
        draft: {
            ...emptyDraft(),
            name,
            kind: web ? 'web' : 'program',
            command: web ? '' : String(server.command),
            args: !web && Array.isArray(server.args) ? server.args.map(String) : [],
            url: web ? String(server.url) : '',
            access: signsIn(server) ? 'signIn' : keys.length > 0 ? 'key' : 'open',
            keys,
        },
        values,
        others: found.length - 1,
    }
}
