import type { ReactNode } from 'react'
import type { McpStatement } from '@saya/acp-client'
import { Disclosure } from '../settings/kit'
import { keyText, reachText, warningText } from './words'

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="saya-mcp-fact">
            <dt className="saya-label">{label}</dt>
            <dd>{children}</dd>
        </div>
    )
}

const Lines = ({ lines }: { lines: string[] }) =>
    lines.length === 0 ? (
        <span className="saya-help">None</span>
    ) : (
        <ol>
            {lines.map((line, i) => (
                <li key={i}>
                    <code>{line}</code>
                </li>
            ))}
        </ol>
    )

/**
 * What a program is given beyond its own variables. The engine says which are the usual system
 * settings; anything else is named at once.
 */
function Given({ passed, usual }: { passed: string[]; usual: string[] }) {
    const others = passed.filter(name => !usual.includes(name))
    return (
        <>
            {others.length > 0 && <Lines lines={others} />}
            {usual.length > 0 && (
                <>
                    <span>The usual system settings</span>
                    <Disclosure label="Show their names">
                        <Lines lines={usual} />
                    </Disclosure>
                </>
            )}
        </>
    )
}

/** Exactly what would run, or where data would go, in the engine's own words. */
export function StatementView({ statement: s }: { statement: McpStatement }) {
    const keys = (s.kind === 'program' ? s.env : s.headers).map(
        k => `${keyText(k)}${k.ownKey ? '' : ' · not this server’s own key'}`
    )
    return (
        <>
            {s.warnings.length > 0 && (
                <div className="saya-banner saya-mcp-warnings" role="alert" data-level="warning">
                    <strong>Read this before you go on</strong>
                    <ul>
                        {s.warnings.map((w, i) => (
                            <li key={i}>{warningText(w)}</li>
                        ))}
                    </ul>
                </div>
            )}
            <p className="saya-mcp-consequence">
                {s.kind === 'program'
                    ? 'This program runs on this computer with your rights.'
                    : 'Your questions and data can go to this address.'}
            </p>
            <dl className="saya-mcp-facts saya-settings-rows">
                {s.kind === 'program' ? (
                    <>
                        <Fact label="Program">
                            <code>{s.command}</code>
                        </Fact>
                        <Fact label="Found at">
                            {s.found === false ? (
                                'Not found on this computer'
                            ) : s.foundAt ? (
                                <code>{s.foundAt}</code>
                            ) : (
                                'Used as written'
                            )}
                        </Fact>
                        {s.pathAdds && (
                            <Fact label="Put first on PATH">
                                <code>{s.pathAdds}</code>
                            </Fact>
                        )}
                        <Fact label="Arguments">
                            <Lines lines={s.args} />
                        </Fact>
                        <Fact label="Folder">
                            <code>{s.folder}</code>
                        </Fact>
                        <Fact label="Variables">
                            <Lines lines={keys} />
                        </Fact>
                        {s.alsoPassed.length > 0 && (
                            <Fact label="Also given">
                                <Given passed={s.alsoPassed} usual={s.usualSettings ?? []} />
                            </Fact>
                        )}
                    </>
                ) : (
                    <>
                        <Fact label="Address">
                            <code>{s.url}</code>
                        </Fact>
                        <Fact label="Where it is">
                            {reachText(s.reach)}
                            {s.encrypted ? '' : ', not encrypted'}
                        </Fact>
                        {s.signIn && (
                            <Fact label="Sign-in">With your browser, after it is saved</Fact>
                        )}
                        <Fact label="Headers">
                            <Lines lines={keys} />
                        </Fact>
                    </>
                )}
            </dl>
        </>
    )
}
