import type { Params } from './script-details'

/** A scripted engine's MCP servers and search service, for looking at those pages. */
export class ToolsScript {
    private planned = 0
    private pending = new Map<string, Params>()
    private servers: Record<string, unknown>[] = [
        program('docs', '/usr/local/bin/docs-server', ['--stdio'], 'user'),
        {
            name: 'team',
            kind: 'web',
            url: 'https://mcp.example.com/mcp',
            reach: 'internet',
            encrypted: true,
            signIn: false,
            headers: [key('Authorization', 'env', 'TEAM_TOKEN', false, false)],
            warnings: [],
            digest: 'd-team',
            signInState: 'not-used',
            layer: 'user',
            editable: true,
            used: true,
        },
        {
            name: 'calendar',
            kind: 'web',
            url: 'https://calendar.example.com/mcp',
            reach: 'internet',
            encrypted: true,
            signIn: true,
            headers: [],
            warnings: [],
            digest: 'd-calendar',
            layer: 'user',
            editable: true,
            used: true,
            signInState: 'needed',
        },
        { ...program('notes', 'npx', ['-y', 'notes-server'], 'project'), editable: false },
    ]
    private search: Params | undefined
    private ends: ((ok: boolean) => void) | undefined

    /** A planned web server that is not set to sign in wants one here. */
    private signs(planId: unknown): boolean {
        const entry = ((this.pending.get(planId as string)?.mcp ?? []) as Params[])[0]
        return !entry?.url || entry.signIn === true
    }

    private stands(name: unknown, signInState: string): void {
        this.servers = this.servers.map(s => (s.name === name ? { ...s, signInState } : s))
    }

    handle(method: string, params: Params): unknown {
        if (method === '_saya/mcp/list') return { servers: this.servers, truncated: false }
        if (method === '_saya/mcp/test' && params.planId && !this.signs(params.planId))
            return { ok: false, error: 'the server wants you to sign in', needs: 'sign-in' }
        if (method === '_saya/mcp/test')
            return {
                ok: true,
                tools: [
                    { name: 'search_docs', description: 'Finds pages in your documents.' },
                    { name: 'read_page', description: 'Reads one page.' },
                ],
                dropped: [],
            }
        if (method === '_saya/mcp/lookUpSignIn') return { ok: true, lookUpId: 'look-1' }
        if (method === '_saya/mcp/signIn')
            return new Promise(resolve => {
                this.ends = ok => {
                    this.ends = undefined
                    if (ok) this.stands(params.name, 'signed-in')
                    resolve(ok ? { ok } : { ok, reason: 'cancelled', error: 'cancelled' })
                }
                setTimeout(() => this.ends?.(true), 8000)
            })
        if (method === '_saya/mcp/cancelSignIn') {
            const cancelled = this.ends !== undefined
            this.ends?.(false)
            return { cancelled }
        }
        if (method === '_saya/mcp/signInAddress')
            return { url: 'https://login.example.com/authorize?client_id=demo' }
        if (method === '_saya/mcp/signOut') {
            this.stands(params.name, 'needed')
            return { signedOut: true }
        }
        if (method === '_saya/websearch/test') return { ok: true, results: 3 }
        if (method === '_saya/setup/plan' && (params.mcp || params.webSearch)) {
            const planId = `tools-${++this.planned}`
            this.pending.set(planId, params)
            const entries = (params.mcp ?? []) as Params[]
            return {
                planId,
                changes: [],
                mcp: entries.filter(e => !e.remove).map(statement),
                keysNoLongerUsed: entries.some(e => e.remove) ? ['mcp.docs.token'] : [],
            }
        }
        if (method === '_saya/setup/apply') {
            const plan = this.pending.get(params.planId as string)
            if (!plan) return undefined
            for (const entry of (plan.mcp ?? []) as Params[]) {
                this.servers = this.servers.filter(s => s.name !== entry.name)
                if (!entry.remove)
                    this.servers.push({
                        ...statement(entry),
                        signInState: entry.signIn === true ? 'needed' : 'not-used',
                        layer: 'user',
                        editable: true,
                        used: true,
                    })
            }
            const search = plan.webSearch as Params | undefined
            if (search) this.search = search.remove ? undefined : search
            return { written: ['config.toml'] }
        }
        return undefined
    }

    /** What `setup/status` adds. */
    status(): object {
        if (!this.search) return {}
        const brave = this.search.provider === 'brave'
        return {
            webSearch: {
                provider: this.search.provider,
                endpoint: this.search.endpoint ?? 'https://api.search.brave.com/res/v1/web/search',
                ...(brave
                    ? { key: { kind: 'keyring', name: 'web_search.brave', resolves: true } }
                    : {}),
                layer: 'user',
                editable: true,
            },
        }
    }
}

const key = (name: string, from: string, at: string, ownKey: boolean, resolves: boolean) => ({
    name,
    from,
    key: at,
    ownKey,
    resolves,
})

const program = (name: string, command: string, args: string[], layer: string) => ({
    name,
    kind: 'program',
    command,
    args,
    folder: '/home/me',
    ...(command.startsWith('/') ? {} : { foundAt: `/usr/local/bin/${command}` }),
    alsoPassed: ['PATH'],
    env: name === 'docs' ? [key('TOKEN', 'keyring', 'mcp.docs.token', true, true)] : [],
    warnings: [],
    digest: `d-${name}`,
    layer,
    editable: true,
    used: layer !== 'project',
})

function statement(entry: Params): Record<string, unknown> {
    const refs = (entry.env ?? entry.headers ?? {}) as Record<string, Params>
    const keys = Object.entries(refs).map(([name, ref]) =>
        key(
            name,
            ref.env ? 'env' : 'keyring',
            (ref.env ?? ref.keyring) as string,
            !ref.chosen,
            true
        )
    )
    const common = { name: entry.name, digest: `d-${String(entry.name)}`, warnings: [] }
    if (entry.url)
        return {
            ...common,
            kind: 'web',
            url: entry.url,
            reach: 'internet',
            encrypted: true,
            signIn: entry.signIn === true,
            headers: keys,
        }
    const command = String(entry.command)
    return {
        ...common,
        kind: 'program',
        command,
        args: entry.args ?? [],
        folder: '/home/me',
        alsoPassed: ['PATH'],
        env: keys,
    }
}

/** The capabilities of an engine that lets servers and web search be set up. */
export function withTools<T extends { agentCapabilities: { _meta: { saya: object } } }>(
    init: T
): T {
    const saya = init.agentCapabilities._meta.saya as { setup?: object }
    return {
        ...init,
        agentCapabilities: {
            ...init.agentCapabilities,
            _meta: {
                saya: {
                    ...saya,
                    mcp: {
                        maxServers: 32,
                        maxErrorChars: 200,
                        config: { version: 1, maxConfigured: 8, testSeconds: 30 },
                        signIn: { version: 1, seconds: 300 },
                    },
                    setup: {
                        ...saya.setup,
                        webSearch: { providers: ['searxng', 'brave'], test: true },
                    },
                },
            },
        },
    }
}
