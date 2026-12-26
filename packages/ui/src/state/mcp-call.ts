export interface McpCall {
    server: string
    tool: string
    /** The name as the engine has it. */
    name: string
}

/**
 * The server and tool of an MCP call, from the engine's title (`mcp__<server>__<tool>`, and in a
 * request ` with <arguments>`). A server's name may hold the separator itself, so the names of
 * the chat's servers decide where they are known.
 */
export function mcpCall(
    title: string | undefined,
    servers: readonly string[] = []
): McpCall | undefined {
    const found = /^mcp__(\S+__\S+)(?= with |$)/.exec(title ?? '')
    if (!found) return undefined
    const rest = found[1]!
    const known = servers
        .filter(server => rest.startsWith(`${server}__`))
        .sort((a, b) => b.length - a.length)[0]
    const server = known ?? rest.slice(0, rest.indexOf('__'))
    const tool = rest.slice(server.length + 2)
    return server && tool ? { server, tool, name: `mcp__${rest}` } : undefined
}

/** A finished or running call, as its line in the chat names it. */
export function toolTitle(title: string): string {
    const call = mcpCall(title)
    return call && call.name === title ? `${call.tool} (${call.server})` : title
}
