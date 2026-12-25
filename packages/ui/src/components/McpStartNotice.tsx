import { useContext } from 'react'
import { McpSettingsContext } from '../transcript/provider-settings'
import type { SessionView } from '../state/types'

/** Said in a chat that is without a server's tools because the server did not start. */
export function McpStartNotice({ session }: { session: SessionView | undefined }) {
    const open = useContext(McpSettingsContext)
    const failed = session?.details?.mcpServers.filter(s => s.status === 'failed') ?? []
    if (failed.length === 0) return null
    const names = failed.map(s => s.name).join(', ')
    const which = failed.length === 1 ? 'The MCP server' : 'The MCP servers'
    return (
        <p className="saya-banner" role="status" data-level="warning">
            {`${which} ${names} did not start, so this chat is without its tools.`}
            {open && (
                <button type="button" className="saya-btn" data-variant="ghost" onClick={open}>
                    MCP servers
                </button>
            )}
        </p>
    )
}
