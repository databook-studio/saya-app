import type { McpTarget } from '@saya/acp-client'
import { visible } from '../utils/visible'

/** The rows that say where an MCP call goes. The title is the server's own words, and named so. */
export function McpFacts({ name, target }: { name: string; target: McpTarget | undefined }) {
    return (
        <>
            {target && (
                <>
                    <dt>MCP server</dt>
                    <dd>{visible(target.server)}</dd>
                    <dt>Goes to</dt>
                    <dd>{target.host ? visible(target.host) : 'A program on this computer'}</dd>
                    {target.title && (
                        <>
                            <dt>The server calls it</dt>
                            <dd>{`“${visible(target.title)}”`}</dd>
                        </>
                    )}
                </>
            )}
            <dt>Tool</dt>
            <dd className="saya-mono">{name}</dd>
        </>
    )
}

/** What leaves with the call, and to whom. */
export function McpNote({ target, more }: { target: McpTarget | undefined; more: boolean }) {
    const who = target ? (target.host ? visible(target.host) : 'The program') : 'The server'
    return (
        <p className="saya-approval-note">
            {`${who} gets ${more ? 'what is shown here' : 'only this request'}.`}
            {!target && ' A server can be a program on this computer or an address on the web.'}
        </p>
    )
}

/** The engine's text, when its first line is the title and the rest is in the rows. */
export const onlyFacts = (text: string, title: string) => {
    const [first, ...rest] = text.split('\n')
    return (
        first === title &&
        rest.length > 0 &&
        rest.every(line => /^(MCP server: |the server calls this tool: )/.test(line))
    )
}
