import type { AcpClient } from '@saya/acp-client'
import type { McpConfig } from '../mcp/types'
import type { WebSearchConfig } from '../websearch/types'
import type { SpendingConfig } from '../spending/types'
import type { SayaStore } from '../state/store'
import type { SpendingTarget } from '../transcript/provider-settings'
import type { ChatHost } from './types'

/** The MCP page's means: only where the engine lets servers be configured and the host keeps keys. */
export function mcpConfig(client: AcpClient, host: ChatHost): McpConfig | undefined {
    const offered = client.capabilities?.saya.mcp?.config
    const signIn = client.capabilities?.saya.mcp?.signIn
    const { providerKeys: keys, pickProgram } = host
    if (!offered || !keys || !client.capabilities?.saya.setup) return undefined
    const { saya } = client
    return {
        key: saya,
        keys,
        list: cwd => saya.mcp.list(cwd),
        test: (request, signal) => saya.mcp.test(request, signal),
        ...(offered.cancelTest ? { cancelTest: name => saya.mcp.cancelTest(name) } : {}),
        testSeconds: offered.testSeconds,
        plan: mcp => saya.setup.plan({ mcp }),
        apply: planId => saya.setup.apply(planId),
        ...(signIn
            ? {
                  signIn: {
                      seconds: signIn.seconds,
                      start: (server, onLookedUp) => saya.mcp.signIn.start(server, onLookedUp),
                      cancel: name => saya.mcp.signIn.cancel(name),
                      address: name => saya.mcp.signIn.address(name),
                      out: name => saya.mcp.signIn.out(name),
                  },
              }
            : {}),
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

/** The Spending page's means, where the engine counts what model calls cost. */
export function spendingConfig(
    store: Pick<SayaStore, 'client' | 'readSpending' | 'refreshSpending'>,
    sessionId: string | undefined,
    target?: SpendingTarget
): SpendingConfig | undefined {
    const { saya, capabilities } = store.client
    if (!capabilities?.saya.spending || !capabilities.saya.setup) return undefined
    return {
        ...(target ? { target } : {}),
        read: () => store.readSpending(sessionId),
        change: async spending => {
            const { planId } = await saya.setup.plan({ spending })
            await saya.setup.apply(planId)
            void store.refreshSpending()
        },
    }
}
