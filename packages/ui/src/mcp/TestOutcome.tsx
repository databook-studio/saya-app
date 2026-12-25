import type { McpTestResult } from '@saya/acp-client'
import { StatusText } from '../settings/kit'
import { NOT_FOUND, notStarted, SIGN_IN_FIRST, wantsSignIn } from './words'

/** What a test found. Everything the server wrote is shown as plain text. */
export function TestOutcome({ result }: { result: McpTestResult }) {
    if (!result.ok)
        return (
            <div role="alert" className="saya-mcp-outcome">
                <StatusText tone="error">The test failed</StatusText>
                {result.error && (
                    <p className="saya-help">
                        {wantsSignIn(result.error) ? SIGN_IN_FIRST : result.error}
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
