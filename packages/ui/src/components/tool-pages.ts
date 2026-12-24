import type { AcpClient } from '@saya/acp-client'
import type { McpConfig } from '../mcp/types'
import type { WebSearchConfig } from '../websearch/types'
import type { ChatHost } from './types'

/** The MCP page's means: only where the engine lets servers be configured and the host keeps keys. */
export function mcpConfig(client: AcpClient, host: ChatHost): McpConfig | undefined {
    const limits = client.capabilities?.saya.mcp?.config
    const { providerKeys: keys, pickProgram } = host
    if (!limits || !keys || !client.capabilities?.saya.setup) return undefined
    const { saya } = client
    return {
        key: saya,
        max: limits.maxConfigured,
        keys,
        list: cwd => saya.mcp.list(cwd),
        test: request => saya.mcp.test(request),
        plan: mcp => saya.setup.plan({ mcp }),
        apply: planId => saya.setup.apply(planId),
        ...(pickProgram ? { pickProgram } : {}),
    }
}

/** The Web search page's means, on the same terms. */
export function webSearchConfig(client: AcpClient, host: ChatHost): WebSearchConfig | undefined {
    const offered = client.capabilities?.saya.setup?.webSearch
    const { providerKeys: keys } = host
    if (!offered || !offered.test || offered.providers.length === 0 || !keys) return undefined
    const { saya } = client
    return {
        services: offered.providers,
        keys,
        status: () => saya.setup.status(),
        plan: webSearch => saya.setup.plan({ webSearch }),
        apply: planId => saya.setup.apply(planId),
        test: planId => saya.setup.testWebSearch(planId),
    }
}
