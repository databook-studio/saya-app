import { useContext, useState } from 'react'
import { McpSettingsContext } from '../transcript/provider-settings'
import type { SessionView } from '../state/types'

type Props = {
    session: SessionView | undefined
    /** Closes the chat and loads it again. Absent: it cannot be done here. */
    onReopen: (() => void) | undefined
}

const which = (names: string[]) =>
    `${names.length === 1 ? 'The MCP server' : 'The MCP servers'} ${names.join(', ')}`

const theirs = (names: string[]) => (names.length === 1 ? 'its' : 'their')

/** Said in a chat that is without a server's tools: it did not start, or it wants a sign-in. */
export function McpStartNotice({ session, onReopen }: Props) {
    const open = useContext(McpSettingsContext)
    const servers = session?.details?.mcpServers ?? []
    const waiting = servers.filter(s => s.needsSignIn).map(s => s.name)
    const failed = servers.filter(s => s.status === 'failed' && !s.needsSignIn).map(s => s.name)
    // Put away for this chat until other servers are concerned.
    const [away, setAway] = useState<readonly string[]>([])
    const keyOf = (names: string[]) => `${session?.sessionId}\n${names.join('\n')}`
    const gone = (names: string[]) => away.includes(keyOf(names))
    const dismiss = (names: string[]) => (
        <button
            type="button"
            className="saya-btn"
            data-variant="ghost"
            onClick={() => setAway(all => [...all, keyOf(names)])}
        >
            Dismiss
        </button>
    )
    return (
        <>
            {waiting.length > 0 && !gone(waiting) && (
                <p className="saya-banner" role="status" data-level="warning">
                    {`${which(waiting)} ${waiting.length === 1 ? 'needs' : 'need'} you to sign in, so this chat is without ${theirs(waiting)} tools. Sign in, then reopen this chat.`}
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
                    {dismiss(waiting)}
                </p>
            )}
            {failed.length > 0 && !gone(failed) && (
                <p className="saya-banner" role="status" data-level="warning">
                    {`${which(failed)} did not start, so this chat is without ${theirs(failed)} tools.`}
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
                    {dismiss(failed)}
                </p>
            )}
        </>
    )
}
