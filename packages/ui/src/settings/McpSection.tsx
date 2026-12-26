import { Server } from 'lucide-react'
import { useState } from 'react'
import type { McpServer } from '@saya/acp-client'
import { describe } from '../panel/useLoad'
import type { ChatPages } from './chat-pages'
import { EmptyState, Group, SettingsPage, StatusText, Switch, type Tone } from './kit'

const STATUS: Record<string, { words: string; tone: Tone }> = {
    connected: { words: 'Connected', tone: 'ok' },
    starting: { words: 'Starting', tone: 'neutral' },
    failed: { words: 'Failed', tone: 'error' },
    disabled: { words: 'Disabled', tone: 'neutral' },
}

type Props = { pages: ChatPages & Required<Pick<ChatPages, 'mcp'>> }

const tools = (n: number) => `${n} ${n === 1 ? 'tool' : 'tools'}`

/** The switches for the servers the open chat loaded. */
function Switches({ pages }: Props) {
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
            {failure && (
                <p className="saya-banner" role="alert" data-level="error">
                    {failure}
                </p>
            )}
            <ul className="saya-settings-rows" aria-label="MCP servers">
                {details?.mcpServers.map(server => (
                    <li key={server.name} className="saya-settings-row" aria-label={server.name}>
                        <div className="saya-settings-row-main">
                            <strong className="saya-label">{server.name}</strong>
                            <span className="saya-actions">
                                {server.needsSignIn ? (
                                    <StatusText tone="warning">Needs sign-in</StatusText>
                                ) : (
                                    <StatusText tone={STATUS[server.status]?.tone}>
                                        {STATUS[server.status]?.words ?? server.status}
                                    </StatusText>
                                )}
                                <span className="saya-help">{tools(server.tools)}</span>
                            </span>
                        </div>
                        <Switch
                            aria-label={`Use ${server.name} in this chat`}
                            checked={server.status !== 'disabled'}
                            disabled={pending === server.name}
                            onChange={on => void toggle(server, on)}
                        />
                        {server.needsSignIn ? (
                            <p className="saya-help">
                                Sign in to it, then reopen this chat to use it.
                            </p>
                        ) : (
                            server.error && (
                                <p className="saya-settings-row-error">{server.error}</p>
                            )
                        )}
                    </li>
                ))}
            </ul>
            <p className="saya-help">
                Your configuration stays as it is, and turning a server on does not retry one that
                failed to start.
            </p>
        </>
    )
}

/** Under the configured servers: what the open chat has, where it has any. */
export function ChatServers({ pages }: Props) {
    if (!pages.sessionId || !pages.details?.mcpServers.length) return null
    return (
        <Group title="In this chat" card={false}>
            <Switches pages={pages} />
        </Group>
    )
}

/** Where servers cannot be configured here: those this chat loaded, with their switches. */
export function McpSection({ pages }: Props) {
    const { details } = pages
    return (
        <SettingsPage
            title="MCP servers"
            description="Extra tools from servers you set up. A switch here applies to this chat only."
        >
            {!pages.sessionId && (
                <EmptyState icon={Server} title="Open a chat to see its MCP servers.">
                    Each chat loads its own set.
                </EmptyState>
            )}
            {pages.sessionId && !details && <p className="saya-help">Loading…</p>}
            {pages.sessionId && details?.mcpServers.length === 0 && (
                <EmptyState icon={Server} title="No MCP servers are configured.">
                    Servers you add in your configuration appear here.
                </EmptyState>
            )}
            {pages.sessionId && details && details.mcpServers.length > 0 && (
                <Switches pages={pages} />
            )}
        </SettingsPage>
    )
}
