import { useContext } from 'react'
import { McpSettingsContext } from '../transcript/provider-settings'
import type { SessionView } from '../state/types'

type Props = {
    session: SessionView | undefined
    /** Closes the chat and loads it again. Absent: it cannot be done here. */
    onReopen: (() => void) | undefined
}

const which = (names: string[]) =>
    `${names.length === 1 ? 'The MCP server' : 'The MCP servers'} ${names.join(', ')}`

/** Said in a chat that is without a server's tools: it did not start, or it wants a sign-in. */
export function McpStartNotice({ session, onReopen }: Props) {
    const open = useContext(McpSettingsContext)
    const servers = session?.details?.mcpServers ?? []
    const waiting = servers.filter(s => s.needsSignIn).map(s => s.name)
    const failed = servers.filter(s => s.status === 'failed' && !s.needsSignIn).map(s => s.name)
    return (
        <>
            {waiting.length > 0 && (
                <p className="saya-banner" role="status" data-level="warning">
                    {`${which(waiting)} ${waiting.length === 1 ? 'needs' : 'need'} you to sign in, so this chat is without its tools. Sign in, then reopen this chat.`}
                    {open && (
                        <button type="button" className="saya-btn" onClick={open}>
                            Sign in
                        </button>
                    )}
                    {onReopen && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={onReopen}
                        >
                            Reopen this chat
                        </button>
                    )}
                </p>
            )}
            {failed.length > 0 && (
                <p className="saya-banner" role="status" data-level="warning">
                    {`${which(failed)} did not start, so this chat is without its tools.`}
                    {open && (
                        <button
                            type="button"
                            className="saya-btn"
                            data-variant="ghost"
                            onClick={open}
                        >
                            MCP servers
                        </button>
                    )}
                </p>
            )}
        </>
    )
}
