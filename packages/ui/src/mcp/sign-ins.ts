import type { McpServerRow, McpSignInResult } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import type { McpConfig } from './types'

/** What was last done about one server's sign-in. */
export type SignInStep =
    /** The engine looks up where to sign in. */
    | { at: 'looking' }
    | { at: 'waiting'; address?: string }
    /** `listed`: the engine's list has been read since, and says how it stands. */
    | { at: 'in' | 'out'; listed?: true }
    | { at: 'cancelled' }
    | { at: 'failed'; doing: 'in' | 'out'; why: string }

type Api = NonNullable<McpConfig['signIn']>

const TOO_LONG = 'It took too long, so it was stopped. Nothing was saved. Try again.'

/** What to do for a provider that takes no app it does not know. */
const clientId = (name: string) =>
    `Its provider does not take apps by themselves. Ask it for a client ID for a native app whose redirect goes to 127.0.0.1. Then add oauth_client_id, and oauth_client_secret if you got one, under [mcp_servers.${name}] in your settings file.`

function ended(name: string, result: McpSignInResult): SignInStep {
    if (result.ok) return { at: 'in' }
    if (result.reason === 'cancelled') return { at: 'cancelled' }
    if (result.needs) return { at: 'failed', doing: 'in', why: clientId(name) }
    return {
        at: 'failed',
        doing: 'in',
        why: result.reason === 'timed-out' ? TOO_LONG : result.error,
    }
}

/**
 * The sign-ins of one engine client. They go on in the engine while the page is closed, so they
 * are kept here and not in the page.
 */
export class SignIns {
    private readonly steps = new Map<string, SignInStep>()
    private readonly listeners = new Set<() => void>()

    readonly subscribe = (listener: () => void) => {
        this.listeners.add(listener)
        return () => void this.listeners.delete(listener)
    }

    readonly step = (name: string) => this.steps.get(name)

    private put(name: string, step: SignInStep): void {
        this.steps.set(name, step)
        for (const listener of [...this.listeners]) listener()
    }

    listed(name: string): void {
        const step = this.steps.get(name)
        if (step?.at === 'in' || step?.at === 'out') this.put(name, { at: step.at, listed: true })
    }

    async start(api: Api, { name, digest }: McpServerRow): Promise<void> {
        const at = this.steps.get(name)?.at
        if (at === 'looking' || at === 'waiting') return
        this.put(name, { at: 'looking' })
        const lookedUp = () => this.put(name, { at: 'waiting' })
        const step = await api.start({ name, digest }, lookedUp).then(
            result => ended(name, result),
            (e: unknown): SignInStep => ({
                at: 'failed',
                doing: 'in',
                why: describe(e),
            })
        )
        this.put(name, step)
    }

    /** Its answer comes to `start`; one that could not be sent leaves it waiting. */
    async cancel(api: Api, name: string): Promise<void> {
        await api.cancel(name).catch(() => false)
    }

    async address(api: Api, name: string): Promise<void> {
        const address = await api.address(name).catch(() => undefined)
        if (address && this.steps.get(name)?.at === 'waiting')
            this.put(name, { at: 'waiting', address })
    }

    async out(api: Api, name: string): Promise<void> {
        const step = await api.out(name).then(
            (): SignInStep => ({ at: 'out' }),
            (e: unknown): SignInStep => ({ at: 'failed', doing: 'out', why: describe(e) })
        )
        this.put(name, step)
    }
}

const kept = new WeakMap<object, SignIns>()

export function signInsOf(key: object): SignIns {
    const found = kept.get(key) ?? new SignIns()
    kept.set(key, found)
    return found
}
