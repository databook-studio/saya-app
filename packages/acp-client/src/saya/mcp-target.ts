import { isObj } from '../protocol/guards'

/** Where an MCP call goes (`_meta.saya.mcp` of a permission request). Untrusted text, bounded. */
export interface McpTarget {
    /** The name it is saved under. */
    server: string
    /** The host of a web server. Absent: a program on this computer. */
    host?: string
    /** The server's name for the tool. */
    tool: string
    /** The server's own title for it: its words. */
    title?: string
}

const MAX_WORDS = 80
const MAX_HOST = 120

const line = (value: unknown): string =>
    typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
const cut = (text: string) => (text.length > MAX_WORDS ? `${text.slice(0, MAX_WORDS - 1)}…` : text)
/** The end of a host says whose it is, so that is what stays. */
const cutHost = (host: string) => (host.length > MAX_HOST ? `…${host.slice(1 - MAX_HOST)}` : host)

/** Nothing unless all that matters can be read: a host left out would read as a program here. */
export function parseMcpTarget(meta: unknown): McpTarget | undefined {
    if (!isObj(meta) || !isObj(meta.saya) || !isObj(meta.saya.mcp)) return undefined
    const { mcp } = meta.saya
    const server = cut(line(mcp.server))
    const tool = cut(line(mcp.tool))
    const host = cutHost(line(mcp.host))
    const title = cut(line(mcp.title))
    if (!server || !tool || (mcp.host !== undefined && !host)) return undefined
    return { server, tool, ...(host ? { host } : {}), ...(title ? { title } : {}) }
}
