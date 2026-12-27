import type { RefObject } from 'react'
import { row, type Access, type Draft } from './model'

type Props = {
    draft: Draft
    /** The engine can save a server that is signed in to. */
    signs: boolean
    values: RefObject<Map<number, string>>
    onChange(patch: Partial<Draft>): void
}

const WORDS: Record<Access, string> = {
    open: 'No sign-in or key',
    key: 'A key',
    signIn: 'Sign in with the browser',
}

/** How a web server lets the person in. The engine says if the choice does not hold. */
export function AccessChoice({ draft, signs, values, onChange }: Props) {
    const choose = (access: Access) => {
        // A key row nobody filled in is not carried to a server without one.
        const keys = draft.keys.filter(k => k.source !== 'new' || values.current.get(k.id))
        if (access === 'key' && keys.length === 0) keys.push(row('Authorization', 'new'))
        onChange({ access, keys })
    }
    const offered: Access[] = signs ? ['open', 'key', 'signIn'] : ['open', 'key']
    return (
        <fieldset className="saya-setup-field saya-mcp-kind">
            <legend>How you get in</legend>
            {offered.map(access => (
                <label key={access}>
                    <input
                        type="radio"
                        name="saya-mcp-access"
                        checked={draft.access === access}
                        onChange={() => choose(access)}
                    />
                    {WORDS[access]}
                </label>
            ))}
            <p className="saya-help">
                {draft.access === 'signIn'
                    ? 'You sign in after it is saved. Nothing opens before that.'
                    : draft.access === 'key'
                      ? 'The server’s instructions say which header it goes in, and if “Bearer” comes before it.'
                      : 'Not sure? Test it in the next step: SAYA says what the server wants.'}
            </p>
        </fieldset>
    )
}
