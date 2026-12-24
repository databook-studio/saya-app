import type { SearchHit } from '@saya/acp-client'
import { baseName } from '../utils/format'
import { Snippet } from './Snippet'

type Props = {
    hits: readonly SearchHit[]
    query: string
    disabled: boolean
    onOpen: (hit: SearchHit) => void
}

/** Found chats that have no row of their own: title, folder and the words. */
export function OtherSaved({ hits, query, disabled, onOpen }: Props) {
    if (hits.length === 0) return null
    return (
        <section className="saya-workspace" aria-label="Other saved chats">
            <h2 className="saya-section-title">Other saved chats</h2>
            <ul className="saya-session-list">
                {hits.map(hit => (
                    <li key={hit.sessionId} className="saya-session">
                        <button
                            type="button"
                            className="saya-session-open"
                            disabled={disabled}
                            title={hit.cwd}
                            onClick={() => onOpen(hit)}
                        >
                            <span className="saya-session-title">{hit.title || 'Chat'}</span>
                            <span className="saya-session-folder">{baseName(hit.cwd)}</span>
                            <Snippet text={hit.snippet} query={query} />
                        </button>
                    </li>
                ))}
            </ul>
        </section>
    )
}
