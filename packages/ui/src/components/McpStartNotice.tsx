import { useContext, useState, type ReactNode } from 'react'
import { McpSettingsContext } from '../transcript/provider-settings'
import type { SessionView } from '../state/types'

type Props = {
    session: SessionView | undefined
    /** Closes the chat and loads it again. Absent: it cannot be done here. */
    onReopen: (() => void) | undefined
}

const which = (names: string[]) =>
    `${names.length === 1 ? 'The MCP server' : 'The MCP servers'} ${names.join(', ')}`

/** The word for one server, or the one for several. */
const by = (names: string[], one: string, more: string) => (names.length === 1 ? one : more)

/** Said in a chat of a server that is slow, did not start, or wants a sign-in. */
export function McpStartNotice({ session, onReopen }: Props) {
    const open = useContext(McpSettingsContext)
    const servers = session?.details?.mcpServers ?? []
    const { ready, late } = session?.serverNews ?? { ready: [], late: [] }
    const named = (is: (s: (typeof servers)[number]) => boolean) =>
        servers.filter(is).map(s => s.name)
    const waiting = named(s => s.needsSignIn === true)
    const starting = named(s => s.status === 'starting')
    const failed = named(s => s.status === 'failed' && !s.needsSignIn && !s.timedOut)
    // Put away for this chat until other servers are concerned.
    const [away, setAway] = useState<readonly string[]>([])
    const line = (
        kind: string,
        names: string[],
        words: string,
        { settings, first, reopen }: { settings: string; first?: boolean; reopen?: boolean }
    ): ReactNode => {
        const key = [session?.sessionId, kind, ...names].join('\n')
        if (names.length === 0 || away.includes(key)) return null
        const quiet = first ? {} : { 'data-variant': 'ghost' }
        return (
            <p
                className="saya-banner"
                role="status"
                data-level={kind === 'starting' || kind === 'ready' ? 'info' : 'warning'}
            >
                {words}
                {open && (
                    <button type="button" className="saya-btn" {...quiet} onClick={open}>
                        {settings}
                    </button>
                )}
                {reopen && onReopen && (
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="ghost"
                        onClick={onReopen}
                    >
                        Reopen this chat
                    </button>
                )}
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    onClick={() => setAway(all => [...all, key])}
                >
                    Dismiss
                </button>
            </p>
        )
    }
    const readyNames = ready.map(s => s.name)
    const tools = ready.reduce((sum, s) => sum + s.tools, 0)
    return (
        <>
            {line(
                'waiting',
                waiting,
                `${which(waiting)} ${by(waiting, 'needs', 'need')} you to sign in, so this chat is without ${by(waiting, 'its', 'their')} tools. Sign in, then reopen this chat.`,
                { settings: 'Sign in', first: true, reopen: true }
            )}
            {line(
                'starting',
                starting,
                `${which(starting)} ${by(starting, 'is', 'are')} still starting. A first start can take a while. SAYA can use ${by(starting, 'its', 'their')} tools from the first message you send once ${by(starting, 'it is', 'they are')} ready.`,
                { settings: 'MCP servers' }
            )}
            {line(
                'ready',
                readyNames,
                `${which(readyNames)} ${by(readyNames, 'is', 'are')} ready. SAYA can use ${by(readyNames, 'its', 'their')} ${tools === 1 ? 'tool' : `${tools} tools`} from your next message.`,
                { settings: 'MCP servers' }
            )}
            {line(
                'late',
                late,
                `${which(late)} did not answer in time, so this chat is without ${by(late, 'its', 'their')} tools. A first start can take longer.${open ? ` Test ${by(late, 'it', 'them')}, then reopen this chat.` : ''}`,
                {
                    settings: `Test ${by(late, 'it', 'them')} in Settings`,
                    first: true,
                    reopen: true,
                }
            )}
            {line(
                'failed',
                failed,
                `${which(failed)} did not start, so this chat is without ${by(failed, 'its', 'their')} tools.`,
                { settings: 'MCP servers' }
            )}
        </>
    )
}
