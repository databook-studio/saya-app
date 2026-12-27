import type { AgentCapabilities } from '../protocol/results'
import { Reader } from '../protocol/guards'
import type { ExtensionHost } from './extensions'
import { flag } from './extensions-types'
import type { McpSignInResult } from './mcp-types'
import { UNTIMED } from './untimed'

const MAX_ERROR = 500
const MAX_ADDRESS = 16_384

const offered = (c: AgentCapabilities) => c.saya.mcp?.signIn !== undefined

/** Signing in to a saved server. The engine opens the browser and keeps what comes back. */
export class SayaMcpSignIn {
    constructor(private readonly host: ExtensionHost) {}

    private call(method: string, params: object, options = {}): Promise<unknown> {
        this.host.require('_meta.saya.mcp.signIn', offered)
        return this.host.call(method, params, options)
    }

    /**
     * Has the engine look up where the server signs people in, then sign in just there. Answers
     * when that has ended: the person is asked, has minutes in the browser, and the engine keeps
     * the time. `onLookedUp` is told in between.
     */
    async start(
        server: { name: string; digest: string },
        onLookedUp?: () => void
    ): Promise<McpSignInResult> {
        const { name, digest } = server
        const lookUp = '_saya/mcp/lookUpSignIn'
        const answer = await this.call(lookUp, { name, digest }, UNTIMED)
        const looked = parseSignIn(lookUp, answer)
        if (!looked.ok) return looked
        const r = new Reader(lookUp)
        const lookUpId = r.str(r.obj(answer, 'result'), 'lookUpId', 'result')
        onLookedUp?.()
        const method = '_saya/mcp/signIn'
        const ended = await this.call(method, { name, digest, lookUpId }, UNTIMED)
        return parseSignIn(method, ended)
    }

    /** False when it had already ended. */
    async cancel(name: string): Promise<boolean> {
        const method = '_saya/mcp/cancelSignIn'
        return flag(method, await this.call(method, { name }), 'cancelled')
    }

    /** What to open by hand where no browser came up. It belongs to one sign-in: never log it. */
    async address(name: string): Promise<string> {
        const method = '_saya/mcp/signInAddress'
        const r = new Reader(method)
        const url = r.str(r.obj(await this.call(method, { name }), 'result'), 'url', 'result')
        // The reason never repeats it.
        if (url.length > MAX_ADDRESS || !isWeb(url)) r.fail('result.url', 'a web address')
        return url
    }

    /** False when there was no sign-in to forget. */
    async out(name: string): Promise<boolean> {
        const method = '_saya/mcp/signOut'
        return flag(method, await this.call(method, { name }), 'signedOut')
    }
}

function isWeb(url: string): boolean {
    try {
        return ['https:', 'http:'].includes(new URL(url).protocol)
    } catch {
        return false
    }
}

/** Only a plain yes is signed in. */
function parseSignIn(method: string, value: unknown): McpSignInResult {
    const o = new Reader(method).obj(value, 'result')
    if (o.ok === true) return { ok: true }
    const reason = o.reason === 'cancelled' || o.reason === 'timed-out' ? o.reason : 'failed'
    const error = typeof o.error === 'string' ? o.error.slice(0, MAX_ERROR) : ''
    const needs = o.needs === 'client-id' ? { needs: o.needs } : {}
    return { ok: false, reason, error, ...needs } as McpSignInResult
}
