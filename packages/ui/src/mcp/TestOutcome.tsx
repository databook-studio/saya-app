import type { McpTestResult } from '@saya/acp-client'
import { StatusText } from '../settings/kit'
import { NOT_FOUND, notStarted } from './words'

type Props = {
    result: McpTestResult
    /** The server is set to sign in: it was only tried too early. */
    signsIn: boolean
    /** Sets it to sign in and shows the review. Absent: it cannot be done here. */
    onSetSignIn?: (() => void) | undefined
}

/** What a test found. Everything the server wrote is shown as plain text. */
export function TestOutcome({ result, signsIn, onSetSignIn }: Props) {
    if (!result.ok && result.needs === 'sign-in')
        return (
            <div role="status" className="saya-mcp-outcome">
                <StatusText tone={signsIn ? 'neutral' : 'warning'}>
                    {signsIn ? 'Sign in first' : 'This server wants you to sign in'}
                </StatusText>
                <p className="saya-help">
                    {signsIn
                        ? 'It can be tested once it is saved and you have signed in.'
                        : 'Nothing opens yet: you check it, save it and then sign in.'}
                </p>
                {!signsIn && onSetSignIn && (
                    <div className="saya-actions">
                        <button type="button" className="saya-btn" onClick={onSetSignIn}>
                            Set it to sign in
                        </button>
                    </div>
                )}
            </div>
        )
    if (!result.ok)
        return (
            <div role="alert" className="saya-mcp-outcome">
                <StatusText tone={result.timedOut ? 'warning' : 'error'}>
                    {result.timedOut ? 'It did not answer in time' : 'The test failed'}
                </StatusText>
                {result.needs === 'key' ? (
                    <p className="saya-help">
                        The server turned SAYA away. A key is probably missing or wrong: give it one
                        in its details.
                    </p>
                ) : (
                    !result.timedOut && result.error && <p className="saya-help">{result.error}</p>
                )}
                {result.timedOut && (
                    <p className="saya-help">
                        A first start can take longer, because it may download something. Test it
                        again.
                    </p>
                )}
                {notStarted(result.error) && <p className="saya-help">{NOT_FOUND}</p>}
            </div>
        )
    const n = result.tools.length
    return (
        <div role="status" className="saya-mcp-outcome">
            <StatusText tone="ok">{`It works: ${n} ${n === 1 ? 'tool' : 'tools'}`}</StatusText>
            <ul className="saya-mcp-tools" aria-label="Tools found">
                {result.tools.map(tool => (
                    <li key={tool.name}>
                        <code>{tool.name}</code>
                        {tool.description && <span className="saya-help">{tool.description}</span>}
                    </li>
                ))}
            </ul>
            {result.dropped.length > 0 && (
                <p className="saya-help">{`Left out: ${result.dropped.join(', ')}`}</p>
            )}
        </div>
    )
}
