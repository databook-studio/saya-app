import { isObj } from '../protocol/guards'
import type { AgentCapabilities } from '../protocol/results'
import type { ExtensionHost } from './extensions'
import { SayaMcpSignIn } from './mcp-sign-in'
import { parseMcpList, parseMcpTest } from './mcp-parse'
import type { McpList, McpTestRequest, McpTestResult } from './mcp-types'
import { UNTIMED } from './untimed'

export const hasMcpConfig = (c: AgentCapabilities) => c.saya.mcp?.config !== undefined

const canCancel = (c: AgentCapabilities) => c.saya.mcp?.config?.cancelTest === true

/**
 * The configured MCP servers. Adding, changing and removing go through setup's plan and apply;
 * listing starts and contacts nothing.
 */
export class SayaMcp {
    readonly signIn: SayaMcpSignIn

    constructor(private readonly host: ExtensionHost) {
        this.signIn = new SayaMcpSignIn(host)
    }

    /** The engine lets a host add, change and remove servers. */
    get configurable(): boolean {
        const caps = this.host.capabilities()
        return caps !== undefined && hasMcpConfig(caps)
    }

    async list(cwd?: string, signal?: AbortSignal): Promise<McpList> {
        this.host.require('_meta.saya.mcp.config', hasMcpConfig)
        const method = '_saya/mcp/list'
        const params = cwd ? { cwd } : {}
        return parseMcpList(method, await this.host.call(method, params, { signal }))
    }

    /** Starts or contacts the server once. The app may ask the person first, so it is not timed. */
    async test(request: McpTestRequest, signal?: AbortSignal): Promise<McpTestResult> {
        this.host.require('_meta.saya.mcp.config', hasMcpConfig)
        const method = '_saya/mcp/test'
        return parseMcpTest(method, await this.host.call(method, request, { signal, ...UNTIMED }))
    }

    /** Stops the test of that server; the next one can start at once. False when none ran. */
    async cancelTest(name: string): Promise<boolean> {
        this.host.require('_meta.saya.mcp.config.cancelTest', canCancel)
        const result = await this.host.call('_saya/mcp/cancelTest', { name }, {})
        return isObj(result) && result.cancelled === true
    }
}
