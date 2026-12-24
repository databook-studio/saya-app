import { useState } from 'react'
import type { McpServer } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import type { ChatPages } from './chat-pages'

const STATUS: Record<string, string> = {
    connected: 'Connected',
    failed: 'Failed',
    disabled: 'Disabled',
}

type Props = { pages: ChatPages & Required<Pick<ChatPages, 'mcp'>> }

const tools = (n: number) => `${n} ${n === 1 ? 'tool' : 'tools'}`

/** The servers this chat loaded, each with a switch that applies to this chat only. */
export function McpSection({ pages }: Props) {
    const { details, mcp } = pages
    const [pending, setPending] = useState<string>()
    const [failure, setFailure] = useState<string>()
    const toggle = async (server: McpServer, on: boolean) => {
        setPending(server.name)
        setFailure(undefined)
        try {
            await mcp.setEnabled(server.name, on)
        } catch (e) {
            setFailure(describe(e))
        } finally {
            setPending(undefined)
        }
    }
    return (
        <>
            <p className="saya-field-hint">
                A switch here applies to this chat only. It does not change your configuration, and
                other chats keep their own. Turning a server on does not retry one that failed to
                start.
            </p>
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            {!pages.sessionId && <p className="saya-empty">Open a chat to see its MCP servers.</p>}
            {pages.sessionId && !details && <p className="saya-empty">Loading…</p>}
            {pages.sessionId && details?.mcpServers.length === 0 && (
                <p className="saya-empty">No MCP servers are configured.</p>
            )}
            {pages.sessionId && details && details.mcpServers.length > 0 && (
                <ul className="saya-settings-rows" aria-label="MCP servers">
                    {details.mcpServers.map(server => (
                        <li
                            key={server.name}
                            className="saya-settings-row"
                            aria-label={server.name}
                        >
                            <div className="saya-settings-row-main">
                                <strong>{server.name}</strong>
                                <span className="saya-field-hint">
                                    {STATUS[server.status] ?? server.status}
                                </span>
                                <span className="saya-field-hint">{tools(server.tools)}</span>
                            </div>
                            {server.error && (
                                <p className="saya-settings-row-error">{server.error}</p>
                            )}
                            <input
                                type="checkbox"
                                role="switch"
                                aria-label={`Use ${server.name} in this chat`}
                                checked={server.status !== 'disabled'}
                                disabled={pending === server.name}
                                onChange={event => void toggle(server, event.target.checked)}
                            />
                        </li>
                    ))}
                </ul>
            )}
        </>
    )
}
